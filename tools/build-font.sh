#!/usr/bin/env bash
set -euo pipefail

# Build TrueType (glyf) subset of Noto Sans TC for jsPDF (8.1 P1-b / D-48)
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# 兩套字集：完整（預設檔名）與精簡（檔名加 -core，PDF 先載這一套，遇到其他字才載完整字型）
CHARSET_BASE="${ROOT_DIR}/tools/font-charset"
PYTHON="${PYTHON:-python}"
VENDOR_DIR="${ROOT_DIR}/vendor"
SRC_FONT="${NOTO_FONT_SRC:-}"

if [[ -z "${SRC_FONT}" ]]; then
  for cand in \
    "/c/Windows/Fonts/NotoSansTC-VF.ttf" \
    "C:/Windows/Fonts/NotoSansTC-VF.ttf" \
    "${ROOT_DIR}/NotoSansTC[wght].ttf" \
    "/usr/share/fonts/truetype/noto/NotoSansTC[wght].ttf"; do
    if [[ -f "${cand}" ]]; then
      SRC_FONT="${cand}"
      break
    fi
  done
fi

if [[ -z "${SRC_FONT}" || ! -f "${SRC_FONT}" ]]; then
  echo "Error: NotoSansTC variable TTF not found. Set NOTO_FONT_SRC=/path/to/NotoSansTC[wght].ttf" >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

for WGHT in 400 700; do
  STATIC_TTF="${TMP_DIR}/NotoSansTC-${WGHT}-static.ttf"
  "${PYTHON}" -m fontTools.varLib.instancer "${SRC_FONT}" "wght=${WGHT}" -o "${STATIC_TTF}"
  for SUFFIX in "" "-core"; do
  SUBSET_TTF="${TMP_DIR}/NotoSansTC-${WGHT}${SUFFIX}.subset.ttf"
  "${PYTHON}" -m fontTools.subset "${STATIC_TTF}" \
    --text-file="${CHARSET_BASE}${SUFFIX}.txt" \
    --no-hinting \
    --desubroutinize \
    --layout-features="" \
    --output-file="${SUBSET_TTF}"

  # Verify: must have 'glyf', must NOT have 'CFF ', 'CFF2', 'fvar', and cmap must contain format 4
  "${PYTHON}" - "${SUBSET_TTF}" <<'PY'
import sys
from fontTools.ttLib import TTFont

path = sys.argv[1]
f = TTFont(path)
tables = set(f.keys())
assert "glyf" in tables, f"Missing glyf table in {path}"
for bad in ("CFF ", "CFF2", "fvar"):
    assert bad not in tables, f"Forbidden table {bad!r} found in {path}"
has_fmt4 = any(t.format == 4 for t in f["cmap"].tables)
assert has_fmt4, f"Missing cmap format 4 subtable in {path}"
print(f"Verified {path}: tables={sorted(tables)}, cmap_fmt4={has_fmt4}")
PY

  HASH="$("${PYTHON}" - "${SUBSET_TTF}" <<'PY'
import hashlib, sys
data = open(sys.argv[1], "rb").read()
print(hashlib.sha256(data).hexdigest()[:8])
PY
)"

  rm -f "${VENDOR_DIR}/NotoSansTC-${WGHT}${SUFFIX}."*".ttf"
  OUT_FILE="${VENDOR_DIR}/NotoSansTC-${WGHT}${SUFFIX}.${HASH}.ttf"
  cp "${SUBSET_TTF}" "${OUT_FILE}"
  echo "Built ${OUT_FILE} ($(wc -c < "${OUT_FILE}") bytes)"
  done
done
