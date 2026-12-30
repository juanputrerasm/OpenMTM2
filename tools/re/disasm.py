"""Disassemble MONSTER.EXE from an address (start on an instruction boundary).

    python3 tools/re/disasm.py 585da0 0x100
"""
import sys

import capstone

from recommon import TARGET, read_bytes

start = int(sys.argv[1], 16)
length = int(sys.argv[2], 16) if len(sys.argv) > 2 else 0x100
# CP3 is a 64-bit build.
md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_64 if TARGET in ("cp3", "cp4", "cp4b2", "cp4b2dll", "cp4b3", "cp4b3dll", "cp4b4", "cp4b4dll", "cp4b5", "cp4b6", "cp4b7", "cp4b8", "cp4b9", "cp4b10") else capstone.CS_MODE_32)
for ins in md.disasm(read_bytes(start, length), start):
    print(f"{ins.address:08x}  {ins.mnemonic} {ins.op_str}")
