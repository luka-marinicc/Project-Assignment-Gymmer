import { useLayoutEffect, useRef } from "react";

// Native modal: the browser traps focus, handles Escape and returns focus to the opener.
export default function Dialog({ label, onClose, children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector("[data-autofocus]")?.focus();
    // Closing before React removes the node is what lets the browser return focus.
    return () => dialog.close();
  }, []);

  // `close` fires asynchronously, so ignore it if the dialog was removed or reopened.
  const handleClose = () => {
    if (ref.current?.open === false) onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={handleClose}
      className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none bg-transparent p-0 text-inherit"
    >
      {children}
    </dialog>
  );
}
