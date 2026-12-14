import {inflateSync} from 'node:zlib'
// Minimal 8-bit non-interlaced PNG decoder (Chrome screenshots) → {width,height,data:RGBA}
export function decodePNG(buf) {
  let p=8,width,height,depth,type,idat=[]
  while(p<buf.length){
    const len=buf.readUInt32BE(p),kind=buf.toString('ascii',p+4,p+8),body=buf.subarray(p+8,p+8+len)
    if(kind==='IHDR'){width=body.readUInt32BE(0);height=body.readUInt32BE(4);depth=body[8];type=body[9];if(body[12])throw Error('interlaced')}
    else if(kind==='IDAT')idat.push(body)
    else if(kind==='IEND')break
    p+=12+len
  }
  if(depth!==8)throw Error('depth '+depth)
  const bpp={2:3,6:4,0:1,4:2}[type],raw=inflateSync(Buffer.concat(idat)),stride=width*bpp
  const out=Buffer.alloc(width*height*4),prev=Buffer.alloc(stride),cur=Buffer.alloc(stride)
  for(let y=0;y<height;y++){
    const f=raw[y*(stride+1)],line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1))
    for(let i=0;i<stride;i++){
      const a=i>=bpp?cur[i-bpp]:0,b=prev[i],c=i>=bpp?prev[i-bpp]:0
      let v=line[i]
      if(f===1)v+=a;else if(f===2)v+=b;else if(f===3)v+=(a+b)>>1
      else if(f===4){const pp=a+b-c,pa=Math.abs(pp-a),pb=Math.abs(pp-b),pc=Math.abs(pp-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c}
      cur[i]=v&255
    }
    for(let x=0;x<width;x++){const o=(y*width+x)*4,s=x*bpp
      if(bpp>=3){out[o]=cur[s];out[o+1]=cur[s+1];out[o+2]=cur[s+2];out[o+3]=bpp===4?cur[s+3]:255}
      else{out[o]=out[o+1]=out[o+2]=cur[s];out[o+3]=255}}
    cur.copy(prev)
  }
  return {width,height,data:out}
}
