"""Rebuild the supplied CC0 recordings. Requires ffmpeg with libmp3lame.

Usage: python3 scripts/prepare-world-ambience.py /path/to/source/wavs
Intermediate PCM stays outside the repository. See LICENSES.md for provenance.
"""
import argparse
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('sources', type=Path)
args = parser.parse_args()
output = Path(__file__).resolve().parents[1] / 'public/sounds/ambience'
output.mkdir(parents=True, exist_ok=True)
sources = {
    'coast': args.sources / '145213__rmutt__oceanwaves-1.wav',
    'trees': args.sources / '523389__anya_media__forest-close-up-of-trees-rustling-in-the-wind.wav',
    'birds': args.sources / '288899__petebuchwald__rocky-mountain-outdoors-wind-and-birds.wav',
}
for source in sources.values():
    if not source.is_file():
        parser.error(f'Missing required source: {source}')

filters = {
    'coastal': ('[0:a]highpass=f=65,lowpass=f=7500,adeclick,volume=-4dB,asplit=3[h][b][t];'
        '[h]atrim=0:2,asetpts=PTS-STARTPTS[head];'
        '[b]atrim=2:53.369274376,asetpts=PTS-STARTPTS[body];'
        '[t]atrim=53.369274376,asetpts=PTS-STARTPTS[tail];'
        '[tail][head]acrossfade=d=2:c1=qsin:c2=qsin[seam];'
        '[body][seam]concat=n=2:v=0:a=1[out]'),
    'alpine': ('[0:a]atrim=20:104,asetpts=PTS-STARTPTS,highpass=f=100,lowpass=f=6500,adeclick,volume=31dB[a];'
        '[1:a]atrim=4:88,asetpts=PTS-STARTPTS,highpass=f=140,lowpass=f=5500,adeclick,volume=28dB[b];'
        '[a][b]amix=inputs=2:normalize=0,alimiter=limit=0.5:level=0:latency=1,asplit=3[h][m][t];'
        '[h]atrim=0:4,asetpts=PTS-STARTPTS[head];'
        '[m]atrim=4:80,asetpts=PTS-STARTPTS[body];'
        '[t]atrim=80:84,asetpts=PTS-STARTPTS[tail];'
        '[tail][head]acrossfade=d=4:c1=qsin:c2=qsin[seam];'
        '[body][seam]concat=n=2:v=0:a=1[out]'),
}
with tempfile.TemporaryDirectory(prefix='graphite-ambience-') as tmp:
    for scene, inputs, gain in [('coastal', ['coast'], '-2.5dB'), ('alpine', ['trees', 'birds'], '-1.4dB')]:
        pcm = str(Path(tmp) / f'{scene}.wav')
        cmd = ['ffmpeg', '-hide_banner', '-y']
        for key in inputs:
            cmd += ['-i', str(sources[key])]
        subprocess.run(cmd + ['-filter_complex', filters[scene], '-map', '[out]', '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s24le', pcm], check=True)
        subprocess.run(['ffmpeg', '-hide_banner', '-y', '-i', pcm, '-af', f'volume={gain}', '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '1', '-map_metadata', '-1', str(output / f'{scene}.mp3')], check=True)
