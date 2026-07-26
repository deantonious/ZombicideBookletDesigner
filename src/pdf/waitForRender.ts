/**
 * Waits for every <img> inside the container to finish loading (or fail)
 * before resolving. Both html2canvas (PDF export) and the browser's native
 * print capture whatever is currently painted - a cover illustration or
 * tile/token image that hasn't finished loading yet would render blank.
 */
export async function waitForImages(container: ParentNode): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
    }),
  );
}
