"""Crop the retained browser frame while preserving its renderer ownership."""
import os
import unittest
from unittest.mock import Mock, patch

from desktop.window_host import WindowHost, browser_child_bounds, renderer_insets


class BrowserFrameSizingTests(unittest.TestCase):
    def test_observed_chrome_frame_is_cropped_instead_of_duplicated(self):
        insets = renderer_insets((2048, 355, 2843, 1699), (2060, 413, 2832, 1687), 192)
        self.assertEqual(insets, (12, 58, 11, 12))
        self.assertEqual(browser_child_bounds(795, 1344, insets), (-12, -58, 818, 1414))

    def test_borderless_renderers_and_pixel_rounding_are_supported(self):
        self.assertEqual(renderer_insets((0, 0, 800, 600), (0, 0, 800, 600)), (0, 0, 0, 0))
        self.assertEqual(renderer_insets((0, 0, 800, 600), (0, 0, 801, 600)), (0, 0, 0, 0))
        self.assertEqual(browser_child_bounds(800, 600), (0, 0, 800, 600))

    def test_stale_zero_and_implausible_renderer_bounds_are_ignored(self):
        for rendered in ((0, 0, 0, 0), (0, 0, 100, 100), (-20, 0, 800, 600),
                         (0, 350, 800, 600), (0, 0, 900, 600)):
            with self.subTest(rendered=rendered):
                self.assertIsNone(renderer_insets((0, 0, 800, 600), rendered, 192))

    def test_late_renderer_retries_without_repeated_move_window_calls(self):
        host = WindowHost.__new__(WindowHost)
        host.child, host._child_bounds, host._chrome_insets = 123, None, None
        host._renderer_ready = False
        host.user = user = Mock()
        user.GetParent.return_value = 456
        def client_rect(_window, reference):
            reference._obj.right, reference._obj.bottom = 795, 1344
            return True
        user.GetClientRect.side_effect = client_rect
        user.MoveWindow.return_value = True
        host._read_renderer_insets = Mock(side_effect=[None, (12, 58, 11, 12), (12, 58, 11, 12)])
        host._size_child(456)
        self.assertFalse(host._renderer_ready)
        host._size_child(456)
        self.assertTrue(host._renderer_ready)
        host._size_child(456)
        self.assertEqual(user.MoveWindow.call_count, 2)
        user.MoveWindow.assert_called_with(123, -12, -58, 818, 1414, True)


@unittest.skipUnless(os.name == "nt", "Windows window setup")
class WindowSetupFailureTests(unittest.TestCase):
    def test_failed_parenting_restores_the_original_browser_styles_and_visibility(self):
        user, kernel = Mock(), Mock()
        kernel.GetModuleHandleW.return_value = 1
        user.GetWindowDpiAwarenessContext.return_value = -4
        user.SetThreadDpiAwarenessContext.return_value = -4
        user.GetWindowLongPtrW.side_effect = lambda _window, index: 0x10CF0000 if index == -16 else 0x40000
        user.RegisterClassW.return_value = 1
        user.CreateWindowExW.return_value = 123
        user.GetParent.return_value = None
        user.IsWindow.return_value = True
        def outer_rect(_window, reference):
            reference._obj.right, reference._obj.bottom = 800, 600
            return True
        user.GetWindowRect.side_effect = outer_rect
        host = WindowHost(456)
        with patch("desktop.window_host.api", return_value=(user, kernel)):
            host._run()
        self.assertIsInstance(host.error, RuntimeError)
        self.assertIn("could not attach", str(host.error))
        user.SetWindowLongPtrW.assert_any_call(456, -16, 0x10CF0000)
        user.SetWindowLongPtrW.assert_any_call(456, -20, 0x40000)
        user.ShowWindow.assert_any_call(456, 9)
        user.DestroyWindow.assert_called_once_with(123)
        self.assertTrue(host.ready.is_set())


if __name__ == "__main__":
    unittest.main()
