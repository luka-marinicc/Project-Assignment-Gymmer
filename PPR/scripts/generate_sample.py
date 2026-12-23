#!/usr/bin/env python3
"""Ustvari lastno RGB testno sliko brez prenosa zunanjih fotografij."""
import argparse
from pathlib import Path
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=Path("examples/input.png"))
parser.add_argument("--width", type=int, default=1024)
parser.add_argument("--height", type=int, default=768)
args = parser.parse_args()
if args.width < 1 or args.height < 1:
    parser.error("Dimensions must be positive.")
pixels = bytearray(args.width * args.height * 3)
for y in range(args.height):
    for x in range(args.width):
        i = (y * args.width + x) * 3
        pixels[i] = x * 255 // max(args.width - 1, 1)
        pixels[i + 1] = y * 255 // max(args.height - 1, 1)
        pixels[i + 2] = 80 if (x // 64 + y // 64) % 2 else 175
args.output.parent.mkdir(parents=True, exist_ok=True)
Image.frombytes("RGB", (args.width, args.height), bytes(pixels)).save(args.output)
print(args.output.resolve())
