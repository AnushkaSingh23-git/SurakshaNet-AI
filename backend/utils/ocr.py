import pytesseract
from PIL import Image, ImageOps

MIN_WIDTH = 1200


def tesseract_available() -> bool:
    try:
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def extract_text(image):
    """`image` can be a file path or a file-like object (e.g. BytesIO)."""
    with Image.open(image) as img:
        # Respect phone camera rotation, then work in greyscale for cleaner OCR.
        img = ImageOps.exif_transpose(img).convert("L")

        # Upscale small screenshots while keeping the aspect ratio
        # (forcing 1200x1200 squashed tall phone screenshots and hurt accuracy).
        if img.width < MIN_WIDTH:
            ratio = MIN_WIDTH / img.width
            img = img.resize((MIN_WIDTH, int(img.height * ratio)), Image.LANCZOS)

        img = ImageOps.autocontrast(img)

        text = pytesseract.image_to_string(img, config="--psm 6")

    return text.strip()
