#!/bin/zsh
# mpool.sh <out> <chunks> <A> <B> <rules...>: 25 matches a process, 4 at once
cd /private/tmp/claude-501/s/430474959644/scratchpad/sim-depth
out=$1; chunks=$2; a=$3; b=$4; shift 4
for r in $@; do for c in $(seq 0 $((chunks-1))); do echo $r 25 $((c*1000)) $a $b; done; done | xargs -P 4 -L 1 node match3.mjs >> $out
