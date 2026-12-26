# «OTAM» 3D Reelsi (32 soniya)

Blender (`pip install bpy scipy opencv-python-headless`), Node, Playwright va ffmpeg kerak. To'liq render 4 yadroda bir soatcha.

1. Shu papkada: `ln -s ../brend/node_modules nm` (avval `brend` ichida `npm ci`), `mkdir tex`
2. `pdftoppm -r 90 -png ../kitob/otamning-ismi.pdf tex/pg && node tex.js`
3. Azvuchkani `a.mp3` deb qo'ying (repozitoriyda yo'q), `python3 sfx.py`
4. `yig.sh` dagi ro'yxatni `A D E B F G H J K` qilib, `bash yig.sh`

Vaqtlar azvuchkaga moslangan: sahnalar `scene.py` dagi SHOTS da, yozuvlar `cap.html` da.
