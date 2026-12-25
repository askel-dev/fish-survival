#!/bin/zsh
# pool.sh <out> <rules...> -- chunks of 10 turns, each process one way of playing the fish, 4 at once
cd /private/tmp/claude-501/s/430474959644/scratchpad/sim-depth
out=$1; shift; n=${N:-10}; chunks=(${=CHUNKS:-0 1000 2000 3000 4000 5000 6000 7000})
for r in $@; do for c in $chunks; do for f in ${=FS:-greedy wary digests3 digests7 digests12 baits}; do echo $r $n $c $f ${HS:-rush,close,waits4,waits9,guards}; done; done; done | xargs -P 4 -L 1 node grid3.mjs >> $out
