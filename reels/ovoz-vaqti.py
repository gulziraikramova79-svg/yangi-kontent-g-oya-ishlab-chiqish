import wave,numpy as np
from faster_whisper import WhisperModel
w=wave.open("a.wav"); au=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype("float32")/32768
s,i=WhisperModel("medium",compute_type="int8",cpu_threads=4).transcribe(au,language="uz",word_timestamps=True)
for x in s:
    print(round(x.start,2),round(x.end,2),x.text); print("   "," ".join(f"{q.word.strip()}@{q.start:.2f}" for q in x.words))
