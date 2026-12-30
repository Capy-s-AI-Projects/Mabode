//! Lets the page capture the mouse on macOS (the web's Pointer Lock), for looking around in Walk view.
//!
//! WebKit asks the web view's UI delegate before it captures the mouse and refuses when the delegate
//! has no answer (WebKit bug 244648). wry 0.57.4's delegate has none, so the answer is added to its
//! class here, while the app runs. Names and signature are from WebKit's `WKUIDelegatePrivate.h`:
//!
//! ```objc
//! - (void)_webViewDidRequestPointerLock:(WKWebView *)webView
//!                     completionHandler:(void (^)(BOOL))completionHandler; // macOS 10.14.4
//! ```
//!
//! `_webViewDidLosePointerLock:` only tells the app; WebKit gives the cursor back and tells the page by
//! itself, so it is not needed. The older `_webViewRequestPointerLock:` must stay absent: WebKit calls
//! it in place of the one above, and it cannot say yes.
//!
//! If anything looks different from what is expected here (another wry, another WebKit), nothing is
//! changed. The page is then refused the mouse, as before, and looks around another way
//! (`src/scene/walk/look.ts`).

use block2::Block;
use objc2::ffi::class_addMethod;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::{msg_send, sel};

/// Part of the name of wry's delegate class; the rest is its module path and version.
const DELEGATE: &str = "WryWebViewUIDelegate";

/// The method's type for the Objective-C runtime: void; self, selector, object, block.
const TYPES: &std::ffi::CStr = c"v@:@@?";

type Answer = Block<dyn Fn(Bool)>;

/// WebKit asks whether the page may capture the mouse. The only page is our own: yes.
unsafe extern "C-unwind" fn allow(_this: *mut AnyObject, _cmd: Sel, _webview: *mut AnyObject, answer: *const Answer) {
    // SAFETY: WebKit passes a block taking one BOOL (see above); null is let through unanswered.
    if let Some(answer) = unsafe { answer.as_ref() } {
        answer.call((Bool::YES,));
    }
}

/// Adds the answer to the delegate's class. False when it was left alone.
fn teach(delegate: &AnyObject) -> bool {
    let class: &AnyClass = delegate.class();
    let ask = sel!(_webViewDidRequestPointerLock:completionHandler:);
    let known = class.responds_to(ask) || class.responds_to(sel!(_webViewRequestPointerLock:));
    if known || !class.name().to_string_lossy().contains(DELEGATE) {
        return false;
    }
    // SAFETY: `allow` has the signature that `TYPES` describes and WebKit calls it with.
    unsafe {
        let imp: Imp = std::mem::transmute::<unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *const Answer), Imp>(allow);
        class_addMethod((class as *const AnyClass).cast_mut(), ask, imp, TYPES.as_ptr()).as_bool()
    }
}

/// Call once for the window, on the main thread (Tauri's `with_webview` does that).
///
/// # Safety
/// `webview` must be a valid `WKWebView`, or null.
pub unsafe fn install(webview: *mut std::ffi::c_void) {
    // SAFETY: promised by the caller; `UIDelegate` is a public property of WKWebView.
    let Some(webview) = (unsafe { webview.cast::<AnyObject>().as_ref() }) else { return };
    let delegate: Option<Retained<AnyObject>> = unsafe { msg_send![webview, UIDelegate] };
    let Some(delegate) = delegate else { return };
    if teach(&delegate) {
        // WebKit notes which questions a delegate answers when it is set: set it again. wry keeps
        // it alive (WebKit does not).
        let _: () = unsafe { msg_send![webview, setUIDelegate: &*delegate] };
    } else {
        eprintln!("Walk view: the web view's delegate is not the expected one, so the mouse cannot be captured.");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use block2::RcBlock;
    use objc2::runtime::NSObject;
    use objc2::{define_class, ClassType};
    use std::cell::Cell;
    use std::rc::Rc;

    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "MabodeTestWryWebViewUIDelegate"]
        struct Delegate;
    );
    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "MabodeTestOtherDelegate"]
        struct Other;
    );

    #[test]
    fn answers_yes_when_the_page_asks_for_the_mouse() {
        let delegate: Retained<AnyObject> = unsafe { msg_send![Delegate::class(), new] };
        assert!(teach(&delegate));
        assert!(!teach(&delegate), "only once");

        // Ask the way WebKit does.
        let said = Rc::new(Cell::new(None));
        let hear = said.clone();
        let answer = RcBlock::new(move |yes: Bool| hear.set(Some(yes.as_bool())));
        let webview: Option<&AnyObject> = None;
        let _: () = unsafe { msg_send![&*delegate, _webViewDidRequestPointerLock: webview, completionHandler: &*answer] };
        assert_eq!(said.get(), Some(true));
    }

    #[test]
    fn leaves_other_classes_alone() {
        let other: Retained<AnyObject> = unsafe { msg_send![Other::class(), new] };
        assert!(!teach(&other));
        assert!(!other.class().responds_to(sel!(_webViewDidRequestPointerLock:completionHandler:)));
    }
}
