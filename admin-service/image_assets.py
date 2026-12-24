"""Private subprocess: validate and create image derivatives without changing the original."""
import json
import sys
import warnings
from pathlib import Path
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 16_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)

def prepare(directory: Path):
    original = directory / "original"
    # Restrict decoder selection before opening, not after decoding a different format.
    with Image.open(original, formats=["PNG", "JPEG", "WEBP"]) as src:
        ext = {"PNG":"png", "JPEG":"jpg", "WEBP":"webp"}[src.format]
        if src.width * src.height > Image.MAX_IMAGE_PIXELS or getattr(src, "n_frames", 1) != 1:
            raise ValueError("Invalid image dimensions or animation")
        # Browser honors EXIF; orient derivatives accordingly while retaining original bytes.
        rgb_source = src.mode in ("RGB", "RGBA")
        image = ImageOps.exif_transpose(src).convert("RGBA")
        profile = src.info.get("icc_profile") if rgb_source else None
    icc = {"icc_profile": profile} if profile else {}
    use_webp = False
    if ext != "webp" and rgb_source:
        candidate = directory / "candidate.webp"
        image.save(candidate, format="WEBP", lossless=True, quality=100, method=4, exact=True, **icc)
        with Image.open(candidate, formats=["WEBP"]) as checked:
            use_webp = (candidate.stat().st_size < original.stat().st_size
                        and checked.size == image.size
                        and checked.convert("RGBA").tobytes() == image.tobytes()
                        and checked.info.get("icc_profile") == profile)
        if not use_webp:
            candidate.unlink()
    rgb = Image.new("RGB", image.size, "white")
    rgb.paste(image, mask=image.getchannel("A"))
    share = rgb.copy()
    share.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
    share.save(directory / "share.jpg", format="JPEG", quality=88, optimize=True, **icc)
    thumb = ImageOps.fit(rgb, (400, 250), Image.Resampling.LANCZOS)
    thumb.save(directory / "thumb.jpg", format="JPEG", quality=78, optimize=True, **icc)
    print(json.dumps({"extension": ext, "webp": use_webp}))

if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
