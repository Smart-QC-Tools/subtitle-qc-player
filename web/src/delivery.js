/* ==========================================================================
   Delivery Check (web/delivery): a page of its own, shown in a frame over the suite. Web version only: DELIVERY_B64 is
   empty in the Mac app's page, and its card on the start screen stays hidden.
   ========================================================================== */
const Delivery = (() => {
  const DELIVERY_B64 = '__DELIVERY_B64__';
  let frame = null;
  function open() {
    if (!frame) {
      frame = document.createElement('iframe'); frame.id = 'deliveryFrame'; frame.title = 'Delivery Check'; frame.allow = 'clipboard-write';
      frame.srcdoc = new TextDecoder().decode(Uint8Array.from(atob(DELIVERY_B64), c => c.charCodeAt(0)));
      document.body.appendChild(frame);
    }
    frame.hidden = false; frame.focus();
  }
  function close() { if (frame) frame.hidden = true; }   // (kept: the list of files is still there on the way back)
  window.addEventListener('message', e => { if (frame && e.source === frame.contentWindow && e.data === 'delivery:home') Home.home(); });
  return { open, close, available: !NATIVE && DELIVERY_B64.length > 100 };
})();
