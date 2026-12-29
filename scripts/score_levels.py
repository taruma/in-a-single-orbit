from pathlib import Path
import subprocess as sp, array, math
files=sorted(Path('assets/audio/music').glob('*.wav'))
# Each 1000-sample window at 4 kHz covers a quarter second. The printed bars show relative energy.
def levels(f):
 a=array.array('h',sp.check_output(['ffmpeg','-v','error','-i',str(f),'-ac','1','-ar','4000','-f','s16le','-']))
 return [round(10*math.log10(1+sum(x*x for x in a[i:i+1000])/1000)-90.31) for i in range(0,len(a),1000)]
if __name__=='__main__':
 for i,f in enumerate(files):
  l=levels(f)
  print(i,f.name[:14],len(l)/4,max(l))
  print(' '.join(''.join(' .:-=+ox#@'[max(0,9+(max(l[j:j+4])-max(l))//3)] for j in range(k,min(k+40,len(l)),4)) for k in range(0,len(l),40)))
