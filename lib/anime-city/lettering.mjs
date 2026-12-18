// Printed in place on shop panels, vending machine and street furniture. Transparent
// paper lets the same inks sit on several different City sign surfaces.
export const print = { cafe: 0, blade: 1, flag: 2, poster: 3, soda: 4, slot: 5, street: 6, mirror: 7, door: 8, bakery: 9, emblem: 10 }
export function lettering() {
  const paper = document.createElement('canvas')
  paper.width = paper.height = 1536
  const g = paper.getContext('2d')
  g.scale(3, 3)
  const navy = '#18374a', white = '#fff4d6', red = '#f4472f', blue = '#158799', yellow = '#ffbf3f'
  function tile(id, draw) {
    g.save()
    g.translate((id % 4) * 128, Math.floor(id / 4) * 128)
    g.beginPath(); g.rect(0, 0, 128, 128); g.clip()
    draw()
    g.restore()
  }
  function word(text, x, y, size, ink, width = 120) {
    g.fillStyle = ink
    g.font = '900 ' + size + 'px "Helvetica Neue", "Hiragino Sans", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, x, y, width)
  }
  function disc(x, y, r, ink) {
    g.fillStyle = ink; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill()
  }
  function wave(x, y, scale, ink, sun) {
    g.save(); g.translate(x, y); g.scale(scale, scale)
    disc(10, -13, 20, sun)
    for (let i = 0; i < 3; i++) {
      g.fillStyle = ink
      g.beginPath()
      g.moveTo(-42, 6); g.bezierCurveTo(-9, -26, 2, 14, 42, -6)
      g.bezierCurveTo(17, 28, -7, -4, -42, 6); g.fill()
      g.translate(2, 10); g.scale(.88, .92)
    }
    g.restore()
  }
  tile(print.cafe, () => {
    g.scale(1, 4.5)
    wave(15, 15, .31, blue, red)
    word('N A M I', 55, 15, 18, navy, 50)
    word('喫 茶 ナ ミ', 103, 15, 10, navy, 36)
  })
  tile(print.blade, () => {
    g.scale(1, .31)
    wave(64, 65, 1.16, navy, white)
    for (const [i, v] of ['喫', '茶', 'ナ', 'ミ'].entries()) word(v, 64, 145 + i * 72, 76, white, 90)
  })
  tile(print.emblem, () => wave(64, 65, 1.2, white, yellow))
  tile(print.flag, () => { word('氷', 64, 55, 84, red); wave(64, 100, .9, blue, yellow) })
  tile(print.poster, () => {
    g.fillStyle = blue; g.fillRect(0, 0, 128, 128)
    disc(88, 52, 37, yellow); wave(45, 70, 1.3, white, red)
    word('SUMMER  •  BLEND', 64, 113, 12, white)
  })
  tile(print.soda, () => {
    g.transform(1, -.13, -.12, 1, 10, 7)
    word('S O R A', 64, 61, 60, white, 102); word('ソ ー ダ', 64, 99, 22, white)
    disc(98, 22, 5, white); disc(88, 14, 3, white)
  })
  tile(print.slot, () => word('▼    取 出 口    ▼', 64, 60, 55, white, 85))
  tile(print.street, () => { word('KIRI   ST', 64, 44, 67, white, 106); word('霧 坂    1 0 0  →', 64, 98, 36, white, 100) })
  tile(print.mirror, () => {
    disc(64,64,63,'#78d7ce')
    g.beginPath(); g.arc(64,64,62,0,Math.PI*2); g.clip()
    g.fillStyle = '#516473'; g.fillRect(0,66,128,62)
    g.fillStyle = '#c7bca2'; g.fillRect(0,34,53,51); g.fillRect(76,17,62,73)
    g.fillStyle = navy
    for (let y = 42; y < 75; y += 21) for (let x = 0; x < 124; x += 19) {
      if (x < 48 || x > 79) g.fillRect(x,y,10,12)
    }
    g.fillStyle = white; g.fillRect(33,100,59,5); disc(47,19,6,white)
  })
  tile(print.door, () => word('OPEN', 64, 67, 70, navy, 104))
  tile(print.bakery, () => { word('こ む ぎ   •   P A N', 64, 68, 64, navy, 100) })
  return paper
}
