/** Le presse-papiers n'accepte que le PNG : les autres formats sont redessinés. */
async function versPng(blob: Blob): Promise<Blob> {
  if (blob.type === "image/png") return blob;
  const adresse = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = adresse;
    await image.decode();
    const toile = document.createElement("canvas");
    toile.width = image.naturalWidth;
    toile.height = image.naturalHeight;
    toile.getContext("2d")?.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((ok) => toile.toBlob(ok, "image/png"));
    if (!png) throw new Error("image illisible");
    return png;
  } finally {
    URL.revokeObjectURL(adresse);
  }
}

export async function copierImage(src: string): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    throw new Error("presse-papiers indisponible");
  }
  const reponse = await fetch(src);
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  const png = await versPng(await reponse.blob());
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}
