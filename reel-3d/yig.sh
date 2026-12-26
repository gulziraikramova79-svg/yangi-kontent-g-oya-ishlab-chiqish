for i in 0 1 2 3; do ( for s in D E F G J; do TH=1 python3 -W ignore scene.py $s w$i 720 9 fr 2>&1 | grep -E "^FR|Error"; done ) > q$i.log & done; wait
python3 final.py && rm -rf fc && node cap.js fi fc
ffmpeg -y -loglevel error -framerate 24 -i fc/%05d.jpg -i a.mp3 -i sfx.wav -filter_complex "[0:v]eq=gamma=1.12:saturation=0.96,noise=alls=2:allf=t,format=yuv420p[v];[1:a]apad[a];[a][2:a]amix=2:duration=shortest:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9[o]" -map "[v]" -map "[o]" -c:v libx264 -crf 20 -preset medium -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart otam-3d.mp4
ls fr | wc -l; ls -la otam-3d.mp4
