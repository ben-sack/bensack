// Printed in place on shop panels, vending machine and street furniture. Transparent
// paper lets the same inks sit on several different City sign surfaces.
export const print = { cafe: 0, blade: 1, flag: 2, poster: 3, soda: 4, slot: 5, street: 6, mirror: 7, door: 8, bakery: 9, emblem: 10, noodles: 11, records: 12, florist: 13, port: 14, gate: 15,
  books: 16, disk: 17, cinema: 18, tea: 19, metro: 20, posterSky: 21, posterMusic: 22, fabric: 23 }
export function lettering() {
  const paper = document.createElement('canvas')
  paper.width = 1536; paper.height = 2304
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
  tile(print.noodles, () => word('麺 処   こ が ね', 64, 68, 68, white))
  tile(print.records, () => word('33⅓   レコード', 64, 68, 72, white))
  tile(print.florist, () => word('花 と 葉', 64, 68, 76, white))
  tile(print.port, () => word('PIER   07', 64, 66, 82, white, 99))
  tile(print.gate, () => {
    word('鈴 坂 商 店 街', 64, 50, 58, white, 102)
    word('S U Z U Z A K A', 64, 99, 29, white, 68)
  })
  function blade(title, paper, icon) {
    g.fillStyle = paper; g.fillRect(0,0,128,128)
    g.scale(1,.244)
    disc(64,65,51,white)
    word(icon,64,63,76,paper,75)
    for (const [i,glyph] of [...title].entries()) word(glyph,64,169+96*i,88,white,88)
  }
  tile(print.books, () => blade('灯台書店',blue,'本'))
  tile(print.disk, () => blade('ステレオ','#e8452b','♪'))
  tile(print.cinema, () => blade('星空映画','#714089','星'))
  tile(print.tea, () => blade('お茶の間','#178460','茶'))
  tile(print.metro, () => {
    g.fillStyle = navy; g.fillRect(0,0,128,128)
    g.scale(1,4)
    disc(15,16,10,yellow); word('M',15,17,13,navy)
    word('鈴 坂 駅',51,16,14,white,41); word('S U Z U Z A K A',96,16,8,white,40)
  })
  tile(print.posterSky, () => {
    g.fillStyle = '#3342a0'; g.fillRect(0,0,128,128)
    disc(75,60,44,'#f97073'); disc(70,48,19,yellow)
    for (let i=0;i<7;i++) {
      g.fillStyle = i%2 ? '#007993' : '#22b7ab'
      g.beginPath(); g.moveTo(0,44+8*i); g.lineTo(128,80-i*i*.24); g.lineTo(128,128); g.lineTo(0,128);g.fill()
    }
    word('海 と 星',44,23,17,white); word('C I N E M A',70,110,12,white)
  })
  tile(print.posterMusic, () => {
    g.fillStyle = yellow; g.fillRect(0,0,128,128)
    disc(88,80,49,navy);disc(88,80,20,red);disc(88,80,5,white)
    g.rotate(-.2); word('MONO',50,35,26,red); word('S T E R E O',26,75,13,white)
  })
  tile(print.fabric, () => {
    g.fillStyle=navy; g.fillRect(0,0,128,128)
    g.scale(1,.71)
    wave(58,74,1.4,white,red)
    word('湾 岸',64,144,35,white)
  })
  return paper
}
