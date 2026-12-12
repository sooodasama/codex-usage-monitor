using System;
using System.Drawing;
using System.Linq;
using UIA = System.Windows.Automation;

namespace CodexMonitor;

// Only the rectangles of buttons in the Codex window are requested. No
// automation names, conversation text, click handlers or focus changes.
internal static class TitleBar
{
    internal readonly record struct Anchor(int Margin, int Top, int Room);
    public static Anchor? Locate(IntPtr hwnd, Rectangle area, double scale)
    {
        try
        {
            var cache = new UIA.CacheRequest { AutomationElementMode = UIA.AutomationElementMode.None };
            cache.Add(UIA.AutomationElement.BoundingRectangleProperty);
            var root = UIA.AutomationElement.FromHandle(hwnd);
            var buttons = new UIA.PropertyCondition(UIA.AutomationElement.ControlTypeProperty, UIA.ControlType.Button);
            UIA.AutomationElementCollection items;
            using (cache.Activate()) items = root.FindAll(UIA.TreeScope.Descendants, buttons);
            var rects = items.Cast<UIA.AutomationElement>().Select(b => b.Cached.BoundingRectangle)
             .Where(r => !r.IsEmpty && r.Width >= 12 * scale && r.Height >= 12 * scale && r.Height <= 52 * scale &&
               r.Top >= area.Top - 8 * scale && r.Top <= area.Top + 20 * scale && r.Right <= area.Right + 8 * scale)
             .OrderByDescending(r => r.Right).ToArray();
            if (rects.Length == 0 || rects[0].Right < area.Right - 20 * scale) return null;
            var center = rects[0].Top + rects[0].Height / 2;
            if (center - area.Top < 13 * scale || center - area.Top > 30 * scale) return null;
            double left = area.Right, limit = area.Left + Math.Min(330 * scale, area.Width * .3);
            int count = 0;
            foreach (var r in rects)
            {
                if (Math.Abs(r.Top + r.Height / 2 - center) > 6 * scale) continue;
                if (r.Right < left - 20 * scale) { limit = Math.Max(limit, r.Right + 8 * scale); break; }
                left = Math.Min(left, r.Left); count++;
            }
            if (count < 2 || left <= limit + 60 * scale) return null;
            var gap = (int)Math.Ceiling((area.Right - left) / scale) + 4;
            return new(gap, Math.Max(0, (int)Math.Round((center - area.Top) / scale) - 14),
                       (int)Math.Floor((area.Right - limit) / scale) - gap);
        }
        catch (Exception) { return null; } // transient UIA failure while changing windows
    }
}
