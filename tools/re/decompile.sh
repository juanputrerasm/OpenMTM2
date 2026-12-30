#!/bin/sh
# Rebuild the git-ignored reverse-engineering workspace in <repo>/re/ from a retail install:
# Ghidra auto-analysis of MONSTER.EXE, a full decompile export, then the derived indexes.
#   MTM2_DIR=~/games/mtm2 tools/re/decompile.sh            (MTM2, into re/)
#   MTM1_DIR=~/games/mtm1 tools/re/decompile.sh mtm1       (MTM1, into re/mtm1/)
#   MTM1BETA_DIR=~/Downloads/mtm_beta tools/re/decompile.sh mtm1beta   (MTM1 June 1996 beta, into re/mtm1beta/)
#   EVO2_DIR=~/games/evo2 tools/re/decompile.sh evo2       (4x4 Evo 2, into re/evo2/)
#   EVO1_DIR=~/games/evo1 tools/re/decompile.sh evo1       (4x4 Evo 1, into re/evo1/)
#   CPR_DIR=~/games/cpr tools/re/decompile.sh cpr          (CART Precision Racing, into re/cpr/)
#   CP3_DIR=~/games/mtm2 tools/re/decompile.sh cp3         (Community Patch 3's monster.exe, x64, into re/cp3/)
#   CP4_DIR=~/games/cp4beta052 tools/re/decompile.sh cp4  (Community Patch 4 beta 0.52, x64, into re/cp4/)
#   CP4B2_DIR=~/games/mtm2 tools/re/decompile.sh cp4b2    (Community Patch 4 beta 0.53, x64, into re/cp4b2/)
#   CP4B2DLL_DIR=~/games/mtm2 tools/re/decompile.sh cp4b2dll  (beta 0.53's trid3d11.dll renderer, into re/cp4b2dll/)
#   CP4B3_DIR=~/Downloads/Beta0.53_hotfix3 tools/re/decompile.sh cp4b3       (beta 0.53 hotfix 3, x64, into re/cp4b3/)
#   CP4B3DLL_DIR=~/Downloads/Beta0.53_hotfix3 tools/re/decompile.sh cp4b3dll (hotfix 3's trid3d11.dll, into re/cp4b3dll/)
#   CP4B4_DIR=~/Downloads/Beta0.53_hotfix4 tools/re/decompile.sh cp4b4       (beta 0.53 hotfix 4, x64, into re/cp4b4/)
#   CP4B4DLL_DIR=~/Downloads/Beta0.53_hotfix4 tools/re/decompile.sh cp4b4dll (hotfix 4's trid3d11.dll, into re/cp4b4dll/)
#   CP4B5_DIR=~/Downloads/Beta0.54 tools/re/decompile.sh cp4b5       (beta 0.54, x64, into re/cp4b5/)
#   CP4B6_DIR=~/Downloads/Beta0.54_hotfix2 tools/re/decompile.sh cp4b6  (beta 0.54 hotfix 2, x64, into re/cp4b6/)
#   CP4B7_DIR=~/Downloads/Beta0.54_hotfix4 tools/re/decompile.sh cp4b7  (beta 0.54 hotfix 4, x64, into re/cp4b7/)
#   CP4B8_DIR=<Beta0.55.zip unpacked> tools/re/decompile.sh cp4b8          (beta 0.55, x64, into re/cp4b8/)
#   CP4B9_DIR=<Beta0.55_hotfix3.zip unpacked> tools/re/decompile.sh cp4b9  (beta 0.55 hotfix 3, x64, into re/cp4b9/)
#   CP4B10_DIR=<Beta0.56hotfix2.zip unpacked> tools/re/decompile.sh cp4b10  (beta 0.56 hotfix 2, x64, into re/cp4b10/)
# Needs Ghidra (brew install ghidra) and Python 3. Takes a few minutes.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
TARGET=${1:-mtm2}
EXE=MONSTER.EXE
HEADLESS=${GHIDRA_HEADLESS:-$(brew --prefix ghidra 2>/dev/null)/libexec/support/analyzeHeadless}
if [ "$TARGET" = mtm1 ]; then
  GAME_DIR=${MTM1_DIR:-$HOME/games/mtm1}
  WORK="$REPO/re/mtm1"
  # MTM1 is not incrementally linked: a third of its code is only reached through MFC message
  # maps and vtables, which FindFuncs.java turns into functions before the export.
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = mtm1beta ]; then
  # The June 1996 MTM1 beta: same toolchain as the retail build.
  GAME_DIR=${MTM1BETA_DIR:-$HOME/Downloads/mtm_beta}
  WORK="$REPO/re/mtm1beta"
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = evo2 ]; then
  # 4x4 Evolution 2 is a Watcom build (AUTO/DGROUP sections, register calling convention).
  GAME_DIR=${EVO2_DIR:-$HOME/games/evo2}
  WORK="$REPO/re/evo2"
  EXE=4x42.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = evo1 ]; then
  # 4x4 Evolution (build 57 era, 4x4LE.exe): Watcom, like Evo 2.
  GAME_DIR=${EVO1_DIR:-$HOME/games/evo1}
  WORK="$REPO/re/evo1"
  EXE=4x4LE.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cpr ]; then
  # CART Precision Racing (CART.EXE, 15 January 1998): MSVC with MFC, like MTM2.
  GAME_DIR=${CPR_DIR:-$HOME/games/cpr}
  WORK="$REPO/re/cpr"
  EXE=CART.EXE
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp3 ]; then
  # Community Patch 3 (monster.exe 2.0.52, a 64-bit MSVC rebuild with MFC), for its UDP direct connect
  # (docs/MONSTER_EXE_ANALYSIS.md 14.5). Its author published no source code.
  GAME_DIR=${CP3_DIR:-$HOME/games/mtm2}
  WORK="$REPO/re/cp3"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4 ]; then
  # Community Patch 4 beta 0.52 (monster.exe 2.0.52.2, x64, DX11/Vulkan only): 16-bit terrain, lakes,
  # vegetation, fog volumes, surface meshes, 3D cockpits (docs/CP4_EXE_ANALYSIS.md). No source code.
  GAME_DIR=${CP4_DIR:-$HOME/games/cp4beta052}
  WORK="$REPO/re/cp4"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b2 ]; then
  # Community Patch 4 beta 0.53 (monster.exe, still "2.0.52.2", MD5 2d80e10e...): waterfalls (.WFL),
  # enhanced water, tire trails, original physics (docs/CP4_EXE_ANALYSIS.md 12-14). No source code.
  GAME_DIR=${CP4B2_DIR:-$HOME/games/mtm2}
  WORK="$REPO/re/cp4b2"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b2dll ]; then
  # Beta 0.53's Direct3D 11 renderer (trid3d11.dll): the gpuWaterfall* / foam entry points the exe calls.
  GAME_DIR=${CP4B2DLL_DIR:-$HOME/games/mtm2}
  WORK="$REPO/re/cp4b2dll"
  EXE=trid3d11.dll
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b3 ]; then
  # Community Patch 4 beta 0.53 hotfix 3 (monster.exe, still "2.0.52.2", built Nov 15 2026): water detail
  # maps (_WDTL/_WMSK), normal strength, waterfall roughFrom / flow tubes / slab back face, slope-cutoff
  # shadows (docs/CP4_EXE_ANALYSIS.md 15). Hotfix 2 is superseded by it. No source code.
  GAME_DIR=${CP4B3_DIR:-$HOME/Downloads/Beta0.53_hotfix3}
  WORK="$REPO/re/cp4b3"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b4 ]; then
  # Community Patch 4 beta 0.53 hotfix 4 (monster.exe, built Nov 16 2026): crash guards that keep the first N of a
  # list, normalStrength 220, the light's allWx field, painted water removed (docs/CP4_EXE_ANALYSIS.md 17). No source code.
  GAME_DIR=${CP4B4_DIR:-$HOME/Downloads/Beta0.53_hotfix4}
  WORK="$REPO/re/cp4b4"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b5 ]; then
  # Community Patch 4 beta 0.54 (monster.exe, built Nov 24 2026, MD5 d863d814...): the 2.0.52.4 engine updates and
  # the client for the OpenMTM2 server's CP4 rooms (docs/CP4_EXE_ANALYSIS.md 18). No source code.
  GAME_DIR=${CP4B5_DIR:-$HOME/Downloads/Beta0.54}
  WORK="$REPO/re/cp4b5"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b6 ] || [ "$TARGET" = cp4b7 ]; then
  # Community Patch 4 beta 0.54 hotfix 2 (Nov 29 2026, keyframed collision, CP4_EXE_ANALYSIS.md 19 and 20) and
  # hotfix 4 (Dec 1 2026, loops on surface models, camera and racing line on them, CP4_EXE_ANALYSIS.md 21). No source.
  if [ "$TARGET" = cp4b6 ]; then GAME_DIR=${CP4B6_DIR:-$HOME/Downloads/Beta0.54_hotfix2}; else GAME_DIR=${CP4B7_DIR:-$HOME/Downloads/Beta0.54_hotfix4}; fi
  WORK="$REPO/re/$TARGET"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b8 ] || [ "$TARGET" = cp4b9 ]; then
  # Community Patch 4 beta 0.55 (Dec 15 2026, CP4_EXE_ANALYSIS.md 22 to 24) and its hotfix 3 (Dec 21 2026,
  # CP4_EXE_ANALYSIS.md 25), which holds hotfixes 1 and 2. No source.
  if [ "$TARGET" = cp4b8 ]; then GAME_DIR=${CP4B8_DIR:-$HOME/Downloads/Beta0.55}; else GAME_DIR=${CP4B9_DIR:-$HOME/Downloads/Beta0.55_hotfix3}; fi
  WORK="$REPO/re/$TARGET"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b10 ]; then
  # Community Patch 4 beta 0.56 hotfix 2 (monster.exe 2.0.53.4, Dec 29 2026, docs/CP4_056_FEATURES.md), which holds
  # hotfix 1. No source.
  GAME_DIR=${CP4B10_DIR:-$HOME/Downloads/Beta0.56hotfix2}
  WORK="$REPO/re/cp4b10"
  EXE=monster.exe
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b4dll ]; then
  # Hotfix 4's Direct3D 11 renderer (trid3d11.dll): code fixes only, the shader text unchanged.
  GAME_DIR=${CP4B4DLL_DIR:-$HOME/Downloads/Beta0.53_hotfix4}
  WORK="$REPO/re/cp4b4dll"
  EXE=trid3d11.dll
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
elif [ "$TARGET" = cp4b3dll ]; then
  # Hotfix 3's Direct3D 11 renderer (trid3d11.dll): shore field, water detail, terrShadowFacing, hill cut.
  GAME_DIR=${CP4B3DLL_DIR:-$HOME/Downloads/Beta0.53_hotfix3}
  WORK="$REPO/re/cp4b3dll"
  EXE=trid3d11.dll
  SCRIPTS="-postScript FindFuncs.java -postScript ExportAll.java"
else
  GAME_DIR=${MTM2_DIR:-$HOME/games/mtm2}
  WORK="$REPO/re"
  SCRIPTS="-postScript ExportAll.java"
fi
mkdir -p "$WORK/ghidra" "$WORK/out" "$WORK/notes"
cp "$GAME_DIR/$EXE" "$WORK/ghidra/$EXE"
chmod u+w "$WORK/ghidra/$EXE"
if [ ! -d "$REPO/re/venv" ]; then
  python3 -m venv "$REPO/re/venv"
  "$REPO/re/venv/bin/pip" -q install -r "$HERE/requirements.txt"
fi
if [ -f "$WORK/ghidra/proj.gpr" ]; then
  "$HEADLESS" "$WORK/ghidra" proj -process "$EXE" -noanalysis \
    -scriptPath "$HERE" -postScript ExportAll.java "$WORK/out"
else
  "$HEADLESS" "$WORK/ghidra" proj -import "$WORK/ghidra/$EXE" -max-cpu 8 \
    -scriptPath "$HERE" $SCRIPTS "$WORK/out"
fi
RE_TARGET=$TARGET "$REPO/re/venv/bin/python" "$HERE/postprocess.py"
if [ "$TARGET" = mtm1 ] || [ "$TARGET" = mtm1beta ]; then
  RE_TARGET=$TARGET "$REPO/re/venv/bin/python" "$HERE/rsrc.py" "$GAME_DIR/MONSTER.EXE" > "$WORK/out/resources.txt"
  RE_TARGET=$TARGET "$REPO/re/venv/bin/python" "$HERE/msgmap.py" > "$WORK/out/msgmaps.txt"
fi
