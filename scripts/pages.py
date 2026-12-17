import pymupdf as fitz, sys, pathlib
from concurrent.futures import ProcessPoolExecutor
from PIL import Image


def render(args):
    path, a, b = args
    doc = fitz.open(path)
    for n in range(a, b):
        page = doc[n - 1]
        pix = page.get_pixmap(matrix=fitz.Matrix(2.35, 2.35))
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        img.save(f"public/pages/{n}.webp", quality=91, method=3)
        img.thumbnail((460, 330))
        img.save(f"public/thumb/{n}.webp", quality=86)


if __name__ == "__main__":
    with ProcessPoolExecutor(8) as pool:
        list(
            pool.map(
                render, [(sys.argv[1], a, min(a + 10, 313)) for a in range(12, 313, 10)]
            )
        )
