/** Lets the browser save something that was put together on this page. */
export function saveFile(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers read it only after this has returned.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}
