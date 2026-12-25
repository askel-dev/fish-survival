#!/bin/zsh
# run.sh <out> <chunks of 25 matches> <A> <B> <rules...>
cd ${0:a:h}; out=$1; chunks=$2; a=$3; b=$4; shift 4
for r in $@; do for c in $(seq 0 $((chunks-1))); do echo $r 25 $((c*1000)) $a $b; done; done | xargs -P 9 -L 1 node match3.mjs >> $out
