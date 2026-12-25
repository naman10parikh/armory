/** Copy text to the clipboard. Resolves only when a copy happened, so a caller can say "Copied" truthfully. */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    // Fallback for non-secure contexts and older browsers where the async Clipboard API is unavailable.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    let ok = false;
    try {
      ta.select();
      ok = document.execCommand("copy"); // false, not a throw, when the browser refuses
    } finally {
      document.body.removeChild(ta);
    }
    if (!ok) throw new Error(`both copy methods were refused: ${String(err)}`);
  }
}
