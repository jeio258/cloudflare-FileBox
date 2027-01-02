var aa=Object.defineProperty;var ia=(e,t,r)=>()=>{if(r)throw r[0];try{return e&&(t=e(e=0)),t}catch(n){throw r=[n],n}};var sa=(e,t)=>{for(var r in t)aa(e,r,{get:t[r],enumerable:!0})};var Do={};sa(Do,{_ALPHANUMERIC:()=>De,_BYTES:()=>po,_ECC_BLOCKS:()=>ho,_ECC_LEVELS:()=>fo,_GF256:()=>ft,_WORDS_PER_BLOCK:()=>mo,_alignmentPatterns:()=>xo,_formatBits:()=>bo,_isBytes:()=>Ro,_maskBits:()=>So,_popcnt:()=>ce,_tests:()=>fi,_versionBits:()=>ir,default:()=>pi,encodeQR:()=>ko});function xo(e){if(e=yo(e),e===1)return[];let t=21+4*(e-1)-7,r=Math.ceil((t-6)/28),n=Math.floor((t-6)/r);n%2?n+=1:(t-6)%r*2>=r&&(n+=2);let o=[6];for(let a=1;a<r;a++)o.push(t-(r-a)*n);return o.push(t),o}function bo(e,t){let r=go[e]<<3|t,n=r;for(let o=0;o<10;o++)n=n<<1^(n>>9)*1335;return(r<<10|n)^21522}function ir(e){let t=e;for(let r=0;r<12;r++)t=t<<1^(t>>11)*7973;return e<<12|t}function Za(e){let{exp:t,log:r}=ft,n=new Uint8Array(e);n[e-1]=1;for(let o=0,a=1;o<e;o++){for(let i=0;i<e;i++){let s=n[i];n[i]=(s?t[r[s]+r[a]]:0)^(i+1<e?n[i+1]:0)}a=t[r[a]+1]}return n}function Qa(e){let t=ao[e];if(t!==void 0)return t;let r=Za(e),{exp:n,log:o}=ft,a=new Uint8Array(256*e);for(let i=1;i<256;i++){let s=o[i],l=i*e;for(let c=0;c<e;c++){let u=r[c];u&&(a[l+c]=n[o[u]+s])}}return ao[e]={gen:r,mul:a}}function wo(e,t,r){let{exp:n,log:o}=ft,a=t.length,i=new Uint8Array(a);if(r!==void 0){let s=a-1;for(let l=0;l<e.length;l++){let c=(e[l]^i[0])*a;for(let u=0;u<s;u++)i[u]=i[u+1]^r[c+u];i[s]=r[c+s]}return i}for(let s=0;s<e.length;s++){let l=e[s]^i[0];if(i.copyWithin(0,1),i[a-1]=0,l)for(let c=0;c<a;c++)t[c]&&(i[c]^=n[o[t[c]]+o[l]])}return i}function pt(e,t){let r=po[e-1],n=mo[t][e-1],o=ho[t][e-1],a=Math.floor(r/o)-n,i=o-r%o;return{words:n,numBlocks:o,shortBlocks:i,blockLen:a,capacity:(r-n*o)*8}}function yo(e){if(typeof e!="number")throw new TypeError(`"ver" expected number, got type=${typeof e}`);if(!Number.isSafeInteger(e))throw new RangeError(`"ver" expected safe integer, got ${e}`);if(e<1||e>40)throw new RangeError(`Invalid version=${e}. Expected number [1..40]`);return e}function vo(e){let t="numeric";for(let r=0;r<e.length;r++){let n=dt[e.charCodeAt(r)];if(!(n>=0))return"byte";n>9&&(t="alphanumeric")}return t}function Eo(e,t,r,n,o){let a=pt(e,t),i=ke[n][Math.floor((e+7)/17)],s=n==="byte"?o.length:r.length;s>=1<<i&&H("Capacity overflow");let l=new Uint8Array(a.capacity>>>3),c=0,u=0,p=0,f=(E,R)=>{for(c=c<<R|E,u+=R;u>=8;)l[p++]=c>>>(u-=8)&255};if(f(Va[n],4),f(s,i),n==="numeric")for(let E=0;E<s;E+=3){let R=Math.min(3,s-E);f(Number(r.slice(E,E+R)),[0,4,7,10][R])}else if(n==="alphanumeric"){for(let E=0;E+1<s;E+=2)f(dt[r.charCodeAt(E)]*45+dt[r.charCodeAt(E+1)],11);s&1&&f(dt[r.charCodeAt(s-1)],6)}else for(let E=0;E<o.length;E++)f(o[E],8);let d=p*8+u;d>a.capacity&&H("Capacity overflow"),u&&(l[p]=c<<8-u&255),d+=Math.min(4,a.capacity-d),d&7&&(d+=8-(d&7));for(let E=d>>>3,R=0;E<l.length;E++,R^=1)l[E]=R?17:236;let{words:m,numBlocks:w,shortBlocks:y,blockLen:h}=a,b=Qa(m),v=[],S=[];for(let E=0,R=0;E<w;E++){let I=h+(E<y?0:1);v.push(l.subarray(R,R+I)),S.push(wo(v[E],b.gen,b.mul)),R+=I}let T=new Uint8Array(l.length+m*w),C=0;for(let E=0;E<=h;E++)for(let R of v)E<R.length&&(T[C++]=R[E]);for(let E=0;E<m;E++)for(let R of S)T[C++]=R[E];return T}function So(e,t){let r=e%2,n=t%2,o=e%3,a=o*(t%3)%3,i=r&n,s=0;return r===n&&(s|=1),n===0&&(s|=2),o===0&&(s|=4),(e+t)%3===0&&(s|=8),(Math.floor(t/2)+Math.floor(e/3))%2===0&&(s|=16),i+a===0&&(s|=32),(i+a)%2===0&&(s|=64),((r^n)+a)%2===0&&(s|=128),s}function ti(e){let t=[1431655765,858993459,252645135,16711935,65535];for(let r=0;r<5;r++){let n=t[r]>>>0,o=1<<r;for(let a=0;a<32;a+=o<<1)for(let i=0;i<o;i++){let s=e[a+i]>>>0,l=e[a+i+o]>>>0,c=(s>>>o^l)&n;e[a+i]=(s^c<<o)>>>0,e[a+i+o]=(l^c)>>>0}}}function lr(e,t){let{size:r,words:n,v:o}=e,a=ei;for(let i=0;i<r;i+=32)for(let s=0;s<n;s++){let l=Math.min(32,r-i);for(let c=0;c<l;c++)a[c]=o[(i+c)*n+s];a.fill(0,l),ti(a);for(let c=0,u=s*32;c<32&&u<r;c++,u++)t.v[u*t.words+(i>>>5)]=a[c]}}function so(e){let{size:t,words:r,v:n}=e,o=t&31?(1<<(t&31))-1>>>0:4294967295,a=0;for(let i=0;i<r;i++){let s=i===r-1?o:4294967295,l=n[3*r+i],c=4294967295,u=n[i]^n[r+i],p=n[r+i]^n[2*r+i],f=n[2*r+i]^l;for(let d=0,m=4*r+i;d<=t-5;d++,m+=r){let w=n[m],y=l^w,h=~(u|p|f|y)&s;h&&(a+=ce(h>>>0)+2*ce((h&c)>>>0)),c=u,u=p,p=f,f=y,l=w}}return a}function lo(e){let{size:t,words:r,v:n}=e,o=t&31?(1<<(t&31))-1>>>0:4294967295,a=0;for(let i=0;i<r;i++){let s=i===r-1?o:4294967295;for(let l=0;l<=t-11;l++){let c=l*r+i,u=n[c],p=n[c+=r],f=n[c+=r],d=n[c+=r],m=n[c+=r],w=n[c+=r],y=n[c+=r],h=n[c+=r],b=n[c+=r],v=n[c+=r],S=n[c+r],T=s&u&~p&f&d&m&~w&y&~(h|b|v|S),C=s&~(u|p|f|d)&m&~w&y&h&b&~v&S;a+=ce(T>>>0)+ce(C>>>0)}}return a}function ri(e,t){return lr(e,t),Co(e,t)}function Co(e,t,r=1/0){let{size:n,words:o,v:a}=e,i=so(e)+so(t);if(i>=r)return i;let s=(1<<n-32*(o-1)-1)-1>>>0,l=0,c=0;for(let d=0;d<n;d++)for(let m=0;m<o;m++){let w=a[d*o+m];if(c+=ce(w>>>0),d===n-1)continue;let y=a[(d+1)*o+m],h=m+1<o?a[d*o+m+1]:0,b=m+1<o?a[(d+1)*o+m+1]:0,v=~(w^y),S=~(w^(w>>>1|h<<31)),T=~(y^(y>>>1|b<<31)),C=v&S&T;m===o-1&&(C&=s),l+=ce(C>>>0)}let u=n*n,p=Math.ceil(Math.max(0,Math.abs(c*100-u*50)-u*5)/(u*5)),f=i+3*l+10*p;return f>=r?f:f+40*(lo(e)+lo(t))}function ni(e,t,r,n){let o=e.size,a=bo(r,n);for(let i=0;i<15;i++){let s=a>>i&1;i<6?z(e,8,i,s):i<8?z(e,8,i+1,s):i===8?z(e,7,8,s):z(e,14-i,8,s),i<8?z(e,o-1-i,8,s):z(e,8,o-15+i,s)}if(z(e,8,o-8,1),t>=7){let i=ir(t);for(let s=0;s<18;s++){let l=i>>s&1,c=o-11+s%3,u=s/3|0;z(e,c,u,l),z(e,u,c,l)}}}function oi(e){let t=21+4*(e-1),r=te(t),n=new Uint8Array(t*t),o=(u,p,f)=>{z(r,u,p,f),n[p*t+u]=1};for(let[u,p]of[[0,0],[t-7,0],[0,t-7]])for(let f=-1;f<8;f++)for(let d=-1;d<8;d++){let m=u+d,w=p+f;if(m<0||w<0||m>=t||w>=t)continue;let y=d>=0&&d<7&&f>=0&&f<7&&(d===0||d===6||f===0||f===6||d>1&&d<5&&f>1&&f<5);o(m,w,y?1:0)}let a=xo(e);for(let u of a)for(let p of a)if(!n[u*t+p])for(let f=-2;f<=2;f++)for(let d=-2;d<=2;d++){let m=Math.max(Math.abs(d),Math.abs(f))!==1;o(p+d,u+f,m?1:0)}for(let u=0;u<t;u++)n[6*t+u]||o(u,6,u%2===0?1:0),n[u*t+6]||o(6,u,u%2===0?1:0);for(let u=0;u<9;u++)u!==6&&(o(8,u,0),o(u,8,0)),u<8&&(o(t-1-u,8,0),o(8,t-1-u,0));if(e>=7)for(let u=0;u<18;u++){let p=t-11+u%3,f=u/3|0;o(p,f,0),o(f,p,0)}let i=[];for(let u=0;u<8;u++)i.push(te(t));let s=new Uint16Array(t*t),l=0;for(let u=t-1,p=-1,f=t-1;u>0;u-=2,p=-p)for(u===6&&(u=5);;f+=p){for(let d=0;d<2;d++){let m=u-d;if(n[f*t+m])continue;let w=f*r.words+(m>>>5);s[l++]=w<<5|m&31;for(let y=0,h=So(m,f);h;y++,h>>=1)h&1&&(i[y].v[w]|=1<<(m&31))}if(f+p<0||f+p>=t)break}let c=i.map(u=>{let p=te(t);return lr(u,p),p.v});return{ver:e,tpl:r.v,pos:s.slice(0,l),planes:i.map(u=>u.v),planesT:c,work:[te(t),te(t),te(t),te(t)]}}function To(e,t,r,n,o=!1){(ut===void 0||ut.ver!==e)&&(ut=oi(e));let{tpl:a,pos:i,planes:s,planesT:l,work:c}=ut,[u,p,f,d]=c;u.v.set(a);let m=Math.min(8*r.length,i.length);for(let h=0;h<m;h++)if(r[h>>>3]&128>>>(h&7)){let b=i[h];u.v[b>>>5]|=1<<(b&31)}let w=n;if(w===void 0){lr(u,p);let h=1/0;for(let b=0;b<8;b++){let v=s[b],S=l[b];for(let C=0;C<f.v.length;C++)f.v[C]=u.v[C]^v[C],d.v[C]=p.v[C]^S[C];let T=Co(f,d,h);T<h&&(h=T,w=b)}}let y=s[w];for(let h=0;h<u.v.length;h++)u.v[h]^=y[h];return o||ni(u,e,t,w),u}function ai(e){let t=0;for(let r=0;r<e.length;r++){let n=e.charCodeAt(r);if(n<128)t++;else if(n<2048)t+=2;else if(n<55296||n>57343)t+=3;else if(n<=56319&&r+1<e.length){let o=e.charCodeAt(r+1);o>=56320&&o<=57343?(t+=4,r++):t+=3}else t+=3}return t}function ii(e,t){let r=ke.byte[Math.floor((e+7)/17)];return Math.min((1<<r)-1,Math.floor((pt(e,t).capacity-4-r)/8))}function Ro(e){return e instanceof Uint8Array||ArrayBuffer.isView(e)&&e.constructor.name==="Uint8Array"&&"BYTES_PER_ELEMENT"in e&&e.BYTES_PER_ELEMENT===1}function si(e){let t=e.W,r=new Array(t);for(let n=0;n<t;n++){let o=new Array(t);for(let a=0;a<t;a++)o[a]=Pe(e,a,n);r[n]=o}return r}function li(e){let t=e.W,r="";for(let n=0;n<t;n+=2){for(let o=0;o<t;o++){let a=Pe(e,o,n),i=n+1>=t?!0:Pe(e,o,n+1);r+=!a&&!i?"\u2588":!a&&i?"\u2580":a&&!i?"\u2584":" "}r+=_o}return r}function ci(e){let t=e.W,r=String.fromCharCode(Ao[1]),n=r+"[0m",o="";for(let a=0;a<t;a++){for(let i=0;i<t;i++)o+=Pe(e,i,a)?`${r}[40m  ${n}`:`${r}[1;47m  ${n}`;o+=_o}return o}function ui(e,t){let r=e.W,n=`<svg viewBox="0 0 ${r} ${r}" xmlns="http://www.w3.org/2000/svg">`,o="",a;for(let i=0;i<r;i++)for(let s=0;s<r;s++){if(!Pe(e,s,i))continue;if(!t){n+=`<rect x="${s}" y="${i}" width="1" height="1" />`;continue}let l=`M${s} ${i}`;if(a){let c=`m${s-a.x} ${i-a.y}`;c.length<=l.length&&(l=c)}o+=`${l}h1v1${s<10?`H${s}`:"h-1"}Z`,a={x:s,y:i}}return t&&(n+=`<path d="${o}"/>`),n+"</svg>"}function uo(e){let t=e.W,r=t*t,n=126,o=Math.floor(r/n),a=r%n,i=new Uint8Array(408+o*(n+2)+2+a+4),s=0,l=d=>{i[s++]=d&255,i[s++]=d>>>8};for(let d of[71,73,70,56,55,97])i[s++]=d;l(t),l(t),i[s++]=246,s+=2,i[s++]=255,i[s++]=255,i[s++]=255,s+=381,i[s++]=44,s+=4,l(t),l(t),i[s++]=0,i[s++]=7;let{m:c,map:u}=e,p=new Uint8Array(t),f=-2;for(let d=0,m=0;d<t;d++){let w=u[d];if(w!==f&&(f=w,p.fill(0),w>=0))for(let y=0;y<t;y++)u[y]>=0&&(p[y]=sr(c,u[y],w));for(let y=0;y<t;){if(m%n===0){let b=r-m;i[s++]=(b<n?b:n)+1,i[s++]=128}let h=Math.min(n-m%n,t-y);i.set(p.subarray(y,y+h),s),s+=h,y+=h,m+=h}}return a===0&&(i[s++]=1,i[s++]=128),i[s++]=1,i[s++]=129,i[s++]=0,i[s++]=59,i}function di(e){let t=e,r;if(typeof t.toBase64=="function")r=t.toBase64();else{let n="";for(let o=0;o<t.length;o+=8192)n+=String.fromCharCode(...t.subarray(o,o+8192));r=btoa(n)}return"data:image/gif;base64,"+r}function ko(e,t="raw",r={}){if(co(e,"text"),co(t,"output"),typeof r!="object"||r===null||Array.isArray(r))throw new TypeError(`"opts" expected object, got type=${typeof r}`);let n=r.version;n!==void 0&&(n=yo(n));let o=r.ecc!==void 0?r.ecc:"medium";fo.includes(o)||H(`invalid ecc=${o}`);let a=r.encoding!==void 0?r.encoding:vo(e);if(ke[a]||H(`invalid encoding=${a}`),a!=="byte"){let b=a==="numeric"?De.slice(0,10):De;for(let v of e)b.includes(v)||H(`Unknown letter: "${v}". Allowed: ${b}`)}r.mask!==void 0&&(ar(r.mask,"opts.mask")<0||r.mask>7)&&H(`invalid mask=${r.mask}`);let i=r.textEncoder;if(a==="byte"&&i===void 0){let b=ii(n===void 0?40:n,o);(e.length>b||ai(e)>b)&&H("Capacity overflow")}let s=a==="byte"?(i!==void 0?i:b=>new TextEncoder().encode(b))(e):void 0;if(s!==void 0&&!Ro(s))throw new TypeError(`"opts.textEncoder" expected Uint8Array, got type=${typeof s}`);let l=a==="byte"?s.length:e.length,c=a==="numeric"?Math.floor(l/3)*10+[0,4,7][l%3]:a==="alphanumeric"?Math.floor(l/2)*11+l%2*6:l*8;if(n===void 0){for(n=1;n<=40;n++){let b=ke[a][Math.floor((n+7)/17)];if(l<1<<b&&4+b+c<=pt(n,o).capacity)break}n>40&&H("Capacity overflow")}else{let b=ke[a][Math.floor((n+7)/17)];(l>=1<<b||4+b+c>pt(n,o).capacity)&&H("Capacity overflow")}let u=Eo(n,o,e,a,s),p=To(n,o,u,r.mask),f=r.border===void 0?2:ar(r.border,"opts.border");if(f<=0)throw new RangeError(`invalid border=${f}`);let d=r.scale===void 0?1:ar(r.scale,"opts.scale");if(d<=0||d>1024)throw new RangeError(`invalid scale factor: ${d}`);let m=(p.size+2*f)*d,w=t==="ascii"||t==="gif"||t==="data-url"?4096:1024;if(m>w)throw new RangeError(`invalid opts: output is ${m}x${m} (max ${w}), reduce border/scale`);let y=new Int32Array(m);for(let b=0;b<m;b++){let v=Math.floor(b/d)-f;y[b]=v>=0&&v<p.size?v:-1}let h={m:p,W:m,map:y};return t==="raw"?si(h):t==="ascii"?li(h):t==="term"?ci(h):t==="svg"?ui(h,r.optimize===void 0?!0:r.optimize):t==="gif"?uo(h):t==="data-url"?di(uo(h)):H(`Unknown output: ${t}`)}var po,fo,mo,ho,go,De,Va,ke,ft,ao,H,dt,io,ce,ei,te,sr,z,ut,ar,co,Pe,Ao,_o,pi,fi,Po=ia(()=>{po=(()=>{let e=[];for(let t=1;t<=40;t++){let r=(16*t+128)*t+64;if(t>=2){let n=Math.floor(t/7)+2;r-=(25*n-10)*n-55,t>=7&&(r-=36)}e.push(r>>>3)}return e})(),fo=["low","medium","quartile","high"],mo={low:[7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],medium:[10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],quartile:[13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],high:[17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]},ho={low:[1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],medium:[1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],quartile:[1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],high:[1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]},go={low:1,medium:0,quartile:3,high:2},De="0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";Va={numeric:1,alphanumeric:2,byte:4},ke={numeric:[10,12,14],alphanumeric:[9,11,13],byte:[8,16,16]},ft=(()=>{let e=new Uint8Array(510),t=new Uint8Array(256);for(let r=0,n=1;r<255;r++)e[r]=e[r+255]=n,t[n]=r,n<<=1,n&256&&(n^=285);return{exp:e,log:t}})();ao=[];H=e=>{throw new Error(e)};dt=(()=>{let e=new Int8Array(128).fill(-1);for(let t=0;t<De.length;t++)e[De.charCodeAt(t)]=t;return e})();io=(()=>{let e=new Uint8Array(65536);for(let t=1;t<e.length;t++)e[t]=e[t>>>1]+(t&1);return e})(),ce=e=>io[e&65535]+io[e>>>16],ei=new Uint32Array(32);te=e=>{let t=e+31>>>5;return{size:e,words:t,v:new Uint32Array(t*e)}},sr=(e,t,r)=>e.v[r*e.words+(t>>>5)]>>>(t&31)&1,z=(e,t,r,n)=>{let o=r*e.words+(t>>>5),a=1<<(t&31);e.v[o]=n?e.v[o]|a:e.v[o]&~a};ar=(e,t)=>{if(typeof e!="number")throw new TypeError(`"${t}" expected number, got type=${typeof e}`);if(!Number.isSafeInteger(e))throw new RangeError(`"${t}" expected safe integer, got ${e}`);return e},co=(e,t)=>{if(typeof e!="string")throw new TypeError(`"${t}" expected string, got type=${typeof e}`);return e};Pe=(e,t,r)=>e.map[t]>=0&&e.map[r]>=0&&sr(e.m,e.map[t],e.map[r])===1,Ao=[10,27],_o=String.fromCharCode(Ao[0]);pi=ko,fi={mat:te,matGet:sr,penalty:ri,drawSymbol:To,encodeData:Eo,rsEcc:wo,detectType:vo,EC_CODE:go,versionBits:ir}});var bt=(e,t,r)=>(n,o)=>{let a=-1;return i(0);async function i(s){if(s<=a)throw new Error("next() called multiple times");a=s;let l,c=!1,u;if(e[s]?(u=e[s][0][0],n.req.routeIndex=s):u=s===e.length&&o||void 0,u)try{l=await u(n,()=>i(s+1))}catch(p){if(p instanceof Error&&t)n.error=p,l=await t(p,n),c=!0;else throw p}else n.finalized===!1&&r&&(l=await r(n));return l&&(n.finalized===!1||c)&&(n.res=l),n}};var br=Symbol();var wr=(e,t)=>new Response(e,{headers:{"Content-Type":t.replace(/^[^;]+/,n=>n.toLowerCase())}}).formData();var yr=32,la=1e4,Ue=e=>"headers"in e,Sr=async(e,t=Object.create(null))=>{let{all:r=!1,dot:n=!1}=t,i=(Ue(e)?e.headers:e.raw.headers).get("Content-Type")?.split(";")[0].trim().toLowerCase();return i==="multipart/form-data"||i==="application/x-www-form-urlencoded"?ca(e,{all:r,dot:n}):{}};async function ca(e,t){if(!Ue(e)&&e.bodyCache.formData)return vr(await e.bodyCache.formData,t);let r=Ue(e)?e.headers:e.raw.headers,n=await e.arrayBuffer(),o=wr(n,r.get("Content-Type")||"");Ue(e)||(e.bodyCache.formData=o);let a=await o;return a?vr(a,t):{}}function vr(e,t){let r=Object.create(null),n={count:0};return e.forEach((o,a)=>{t.all||a.endsWith("[]")?ua(r,a,o):r[a]=o}),t.dot&&Object.entries(r).forEach(([o,a])=>{o.includes(".")&&(da(r,o,a,n),delete r[o])}),r}var ua=(e,t,r)=>{e[t]!==void 0?Array.isArray(e[t])?e[t].push(r):e[t]=[e[t],r]:t.endsWith("[]")?e[t]=[r]:e[t]=r},da=(e,t,r,n)=>{if(/(?:^|\.)__proto__\./.test(t))return;let o=e,a=t.split(".",yr+2);a.length>yr+1&&Er(),a.forEach((i,s)=>{s===a.length-1?o[i]=r:((!o[i]||typeof o[i]!="object"||Array.isArray(o[i])||o[i]instanceof File)&&(n.count++>=la&&Er(),o[i]=Object.create(null)),o=o[i])})},Er=()=>{throw new Error("Nesting limit exceeded")};var yt=e=>{let t=e.split("/");return t[0]===""&&t.shift(),t},Cr=e=>{let{groups:t,path:r}=pa(e),n=yt(r);return fa(n,t)},pa=e=>{let t=[];return e=e.replace(/\{[^}]+\}/g,(r,n)=>{let o=`@${n}`;return t.push([o,r]),o}),{groups:t,path:e}},fa=(e,t)=>{for(let r=t.length-1;r>=0;r--){let[n]=t[r];for(let o=e.length-1;o>=0;o--)if(e[o].includes(n)){e[o]=e[o].replace(n,t[r][1]);break}}return e},$e={},Tr=(e,t)=>{if(e==="*")return"*";let r=e.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);if(r){let n=`${e}#${t}`;return $e[n]||(r[2]?$e[n]=t&&t[0]!==":"&&t[0]!=="*"?[n,r[1],new RegExp(`^${r[2]}(?=/${t})`)]:[e,r[1],new RegExp(`^${r[2]}$`)]:$e[n]=[e,r[1],!0]),$e[n]}return null},Rr=(e,t)=>{try{return t(e)}catch{return e.replace(/(?:%[0-9A-Fa-f]{2})+/g,r=>{try{return t(r)}catch{return r}})}},ma=e=>Rr(e,decodeURI),vt=e=>{let t=e.url,r=t.indexOf("/",t.indexOf(":")+4),n=r;for(;n<t.length;n++){let o=t.charCodeAt(n);if(o===37){let a=t.indexOf("?",n),i=t.indexOf("#",n),s=a===-1?i===-1?void 0:i:i===-1?a:Math.min(a,i),l=t.slice(r,s);return ma(l.includes("%25")?l.replace(/%25/g,"%2525"):l)}else if(o===63||o===35)break}return t.slice(r,n)};var Ar=e=>{let t=vt(e);return t.length>1&&t.at(-1)==="/"?t.slice(0,-1):t},J=(e,t,...r)=>(r.length&&(t=J(t,...r)),`${e?.[0]==="/"?"":"/"}${e}${t==="/"?"":`${e?.at(-1)==="/"?"":"/"}${t?.[0]==="/"?t.slice(1):t}`}`),Oe=e=>{if(e.charCodeAt(e.length-1)!==63||!e.includes(":"))return null;let t=e.split("/"),r=[],n="";return t.forEach(o=>{if(o!==""&&!/\:/.test(o))n+="/"+o;else if(/\:/.test(o))if(o.charCodeAt(o.length-1)===63){r.length===0&&n===""?r.push("/"):r.push(n);let a=o.slice(0,-1);n+="/"+a,r.push(n)}else n+="/"+o}),r.filter((o,a,i)=>i.indexOf(o)===a)},de=e=>e.indexOf("%")!==-1?Rr(e,ha):e,wt=e=>(e.indexOf("+")!==-1&&(e=e.replace(/\+/g," ")),de(e)),_r=(e,t,r)=>{let n=e.indexOf("#",8);n!==-1&&(e=e.slice(0,n));let o;if(!r&&t&&t.indexOf("%")===-1&&t.indexOf("+")===-1){let s=e.indexOf("?",8);if(s===-1)return;for(e.startsWith(t,s+1)||(s=e.indexOf(`&${t}`,s+1));s!==-1;){let l=e.charCodeAt(s+t.length+1);if(l===61){let c=s+t.length+2,u=e.indexOf("&",c);return wt(e.slice(c,u===-1?void 0:u))}else if(l==38||isNaN(l))return"";s=e.indexOf(`&${t}`,s+1)}if(o=/[%+]/.test(e),!o)return}let a=Object.create(null);o??=/[%+]/.test(e);let i=e.indexOf("?",8);for(;i!==-1;){let s=e.indexOf("&",i+1),l=e.indexOf("=",i);l>s&&s!==-1&&(l=-1);let c=e.slice(i+1,l===-1?s===-1?void 0:s:l);if(o&&(c=wt(c)),i=s,c==="")continue;let u;l===-1?u="":(u=e.slice(l+1,s===-1?void 0:s),o&&(u=wt(u))),r?(a[c]&&Array.isArray(a[c])||(a[c]=[]),a[c].push(u)):a[c]??=u}return t?a[t]:a},kr=_r,Dr=(e,t)=>_r(e,t,!0),ha=decodeURIComponent;var Pr=class{raw;#t;#e;routeIndex=0;path;bodyCache={};constructor(e,t="/",r=[[]]){this.raw=e,this.path=t,this.#e=r}param(e){return e?this.#r(e):this.#a()}#r(e){let t=this.#e[0][this.routeIndex]?.[1][e],r=this.#n(t);return r&&de(r)}#a(){let e={},t=Object.keys(this.#e[0][this.routeIndex]?.[1]??{});for(let r of t){let n=this.#n(this.#e[0][this.routeIndex][1][r]);n!==void 0&&(e[r]=de(n))}return e}#n(e){return this.#e[1]?this.#e[1][e]:e}query(e){return kr(this.url,e)}queries(e){return Dr(this.url,e)}header(e){if(e)return this.raw.headers.get(e)??void 0;let t=Object.create(null);return this.raw.headers.forEach((r,n)=>{t[n]=r}),t}async parseBody(e){return Sr(this,e)}#o=e=>{let{bodyCache:t,raw:r}=this,n=t[e];if(n)return n;for(let o in t)return t[o].then(a=>(o==="json"&&(a=JSON.stringify(a)),new Response(a)[e]()));return t[e]=r[e]()};json(){return this.#o("text").then(e=>JSON.parse(e))}text(){return this.#o("text")}arrayBuffer(){return this.#o("arrayBuffer")}bytes(){return this.#o("arrayBuffer").then(e=>new Uint8Array(e))}blob(){return this.#o("blob")}formData(){return this.#o("formData")}addValidatedData(e,t){(this.#t??={})[e]=t}valid(e){return this.#t?.[e]}get url(){return this.raw.url}get method(){return this.raw.method}get[br](){return this.#e}get matchedRoutes(){return this.#e[0].map(([[,e]])=>e)}get routePath(){return this.#e[0].map(([[,e]])=>e)[this.routeIndex].path}};var Mr={Stringify:1,BeforeStream:2,Stream:3},ga=(e,t)=>{let r=new String(e);return r.isEscaped=!0,r.callbacks=t,r};var Et=async(e,t,r,n,o)=>{typeof e=="object"&&!(e instanceof String)&&(e instanceof Promise||(e=e.toString()),e instanceof Promise&&(e=await e));let a=e.callbacks;if(!a?.length)return Promise.resolve(e);o?o[0]+=e:o=[e];let i=Promise.all(a.map(s=>s({phase:t,buffer:o,context:n}))).then(s=>Promise.all(s.filter(Boolean).map(l=>Et(l,t,!1,n,o))).then(()=>o[0]));return r?ga(await i,a):i};var xa="text/plain; charset=UTF-8",St=(e,t)=>({"Content-Type":e,...t}),ve=(e,t)=>new Response(e,t),Ct=class{#t;#e;env={};#r;finalized=!1;error;#a;#n;#o;#u;#l;#c;#s;#d;#p;constructor(e,t){this.#t=e,t&&(this.#n=t.executionCtx,this.env=t.env,this.#c=t.notFoundHandler,this.#p=t.path,this.#d=t.matchResult)}get req(){return this.#e??=new Pr(this.#t,this.#p,this.#d),this.#e}get event(){if(this.#n&&"respondWith"in this.#n)return this.#n;throw Error("This context has no FetchEvent")}get executionCtx(){if(this.#n)return this.#n;throw Error("This context has no ExecutionContext")}get res(){return this.#o||=ve(null,{headers:this.#s??=new Headers})}set res(e){if(this.#o&&e){e=ve(e.body,e);for(let[t,r]of this.#o.headers.entries())if(t!=="content-type")if(t==="set-cookie"){let n=this.#o.headers.getSetCookie();e.headers.delete("set-cookie");for(let o of n)e.headers.append("set-cookie",o)}else e.headers.set(t,r)}this.#o=e,this.finalized=!0}render=(...e)=>(this.#l??=t=>this.html(t),this.#l(...e));setLayout=e=>this.#u=e;getLayout=()=>this.#u;setRenderer=e=>{this.#l=e};header=(e,t,r)=>{this.finalized&&(this.#o=ve(this.#o.body,this.#o));let n=this.#o?this.#o.headers:this.#s??=new Headers;t===void 0?n.delete(e):r?.append?n.append(e,t):n.set(e,t)};status=e=>{this.#a=e};set=(e,t)=>{this.#r??=new Map,this.#r.set(e,t)};get=e=>this.#r?this.#r.get(e):void 0;get var(){return this.#r?Object.fromEntries(this.#r):{}}#i(e,t,r){let n=this.#o?new Headers(this.#o.headers):this.#s;if(typeof t=="object"&&t.headers){n??=new Headers;for(let[a,i]of new Headers(t.headers))a==="set-cookie"?n.append(a,i):n.set(a,i)}if(r){if(!n){let a=0;for(let i in r)if(++a>1||typeof r[i]!="string"){n=new Headers;break}}if(n)for(let a in r){let i=r[a];if(typeof i=="string")n.set(a,i);else{n.delete(a);for(let s of i)n.append(a,s)}}}let o=typeof t=="number"?t:t?.status??this.#a;return ve(e,{status:o,headers:n??r})}newResponse=(...e)=>this.#i(...e);body=(e,t,r)=>this.#i(e,t,r);text=(e,t,r)=>!this.#s&&!this.#a&&!t&&!r&&!this.finalized?new Response(e):this.#i(e,t,St(xa,r));json=(e,t,r)=>this.#i(JSON.stringify(e),t,St("application/json",r));html=(e,t,r)=>{let n=o=>this.#i(o,t,St("text/html; charset=UTF-8",r));return typeof e=="object"?Et(e,Mr.Stringify,!1,{}).then(n):n(e)};redirect=(e,t)=>{let r=String(e);return this.header("Location",/[^\x00-\xFF]/.test(r)?encodeURI(r):r),this.newResponse(null,t??302)};notFound=()=>(this.#c??=()=>ve(),this.#c(this))};var k="ALL",Ir="all",Br=["get","post","put","delete","options","patch","query"],Ne="Can not add a route since the matcher is already built.",Le=class extends Error{};var Ur="__COMPOSED_HANDLER";var ba=e=>e.text("404 Not Found",404),$r=(e,t)=>{if("getResponse"in e){let r=e.getResponse();return t.newResponse(r.body,r)}return console.error(e),t.text("Internal Server Error",500)},Or=class Nr{get;post;put;delete;options;patch;query;all;on;use;router;getPath;_basePath="/";#t="/";routes=[];constructor(t={}){[...Br,Ir].forEach(a=>{this[a]=(i,...s)=>{let l=a.toUpperCase();return typeof i=="string"?this.#t=i:this.#a(l,this.#t,i),s.forEach(c=>{this.#a(l,this.#t,c)}),this}}),this.on=(a,i,...s)=>{for(let l of[i].flat()){this.#t=l;for(let c of[a].flat()){let u=c.toUpperCase();for(let p of s)this.#a(u,this.#t,p)}}return this},this.use=(a,...i)=>(typeof a=="string"?this.#t=a:(this.#t="*",i.unshift(a)),i.forEach(s=>{this.#a(k,this.#t,s)}),this);let{strict:n,...o}=t;Object.assign(this,o),this.getPath=n??!0?t.getPath??vt:Ar}#e(){let t=new Nr({router:this.router,getPath:this.getPath});return t.errorHandler=this.errorHandler,t.#r=this.#r,t.routes=this.routes,t}#r=ba;errorHandler=$r;route(t,r){let n=this.basePath(t);return r.routes.map(o=>{let a;r.errorHandler===$r?a=o.handler:(a=async(i,s)=>(await bt([],r.errorHandler)(i,()=>o.handler(i,s))).res,a[Ur]=o.handler),n.#a(o.method,o.path,a,o.basePath)}),this}basePath(t){let r=this.#e();return r._basePath=J(this._basePath,t),r}onError=t=>(this.errorHandler=t,this);notFound=t=>(this.#r=t,this);mount(t,r,n){let o,a;n&&(typeof n=="function"?a=n:(a=n.optionHandler,n.replaceRequest===!1?o=l=>l:o=n.replaceRequest));let i=a?l=>{let c=a(l);return Array.isArray(c)?c:[c]}:l=>{let c;try{c=l.executionCtx}catch{}return[l.env,c]};o||=(()=>{let l=J(this._basePath,t),c=l==="/"?0:l.length;return u=>{let p=new URL(u.url);return p.pathname=this.getPath(u).slice(c)||"/",new Request(p,u)}})();let s=async(l,c)=>{let u=await r(o(l.req.raw),...i(l));if(u)return u;await c()};return this.#a(k,J(t,"*"),s),this}#a(t,r,n,o){r=J(this._basePath,r);let a={basePath:o!==void 0?J(this._basePath,o):this._basePath,path:r,method:t,handler:n};this.router.add(t,r,[n,a]),this.routes.push(a)}#n(t,r){if(t instanceof Error)return this.errorHandler(t,r);throw t}#o(t,r,n,o){if(o==="HEAD")return(async()=>new Response(null,await this.#o(t,r,n,"GET")))();let a=this.getPath(t,{env:n}),i=this.router.match(o,a),s=new Ct(t,{path:a,matchResult:i,env:n,executionCtx:r,notFoundHandler:this.#r});if(i[0].length===1){let c;try{c=i[0][0][0][0](s,async()=>{s.res=await this.#r(s)})}catch(u){return this.#n(u,s)}return c instanceof Promise?c.then(u=>u||(s.finalized?s.res:this.#r(s))).catch(u=>this.#n(u,s)):c??this.#r(s)}let l=bt(i[0],this.errorHandler,this.#r);return(async()=>{try{let c=await l(s);if(!c.finalized)throw new Error("Context is not finalized. Did you forget to return a Response object or `await next()`?");return c.res}catch(c){return this.#n(c,s)}})()}fetch=(t,...r)=>this.#o(t,r[1],r[0],t.method);request=(t,r,n,o)=>t instanceof Request?this.fetch(r?new Request(t,r):t,n,o):(t=t.toString(),this.fetch(new Request(/^https?:\/\//.test(t)?t:`http://localhost${J("/",t)}`,r),n,o));fire=()=>{addEventListener("fetch",t=>{t.respondWith(this.#o(t.request,t,void 0,t.request.method))})}};var _=()=>Object.create(null);var Fe=[];function Tt(e,t){let r=this.buildAllMatchers(),n=((o,a)=>{let i=r[o]||r[k],s=i[2][a];if(s)return s;let l=a.match(i[0]);if(!l)return[[],Fe];let c=l.indexOf("",1);return[i[1][c],l]});return this.match=n,n(e,t)}var pe="[^/]+",Z=".*",q="(?:|/.*)",V=Symbol(),Lr=new Set(".\\+*[^]$()");function wa(e,t){return e.length===1?t.length===1?e<t?-1:1:-1:t.length===1?1:e===Z||e===q?t===q?-1:1:t===Z||t===q?-1:e===pe?1:t===pe?-1:e.length===t.length?e<t?-1:1:t.length-e.length}var Fr=class Rt{#t;#e;#r=_();insert(t,r,n,o,a){let i=this;for(let s=0,l=t.length;s<l;s++){let c=t[s],u=c.length===1?c==="*"?s===l-1?["","",Z]:["","",pe]:null:c==="/*"?["","",q]:c.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/),p;if(u){let f=u[1],d=u[2]||pe;if(f&&u[2]&&(d===".*"||(d=d.replace(/^\((?!\?:)(?=[^)]+\)$)/,"(?:"),/\((?!\?:)/.test(d))||d.length===1&&Lr.has(d)))throw V;if(p=i.#r[d],!p){if(d!==Z&&d!==q){for(let m in i.#r)if((d.length>1||m.length>1)&&m!==Z&&m!==q)throw V}p=i.#r[d]=new Rt}f!==""&&(p.#e??=o.varIndex++,n.push([f,p.#e]))}else if(p=i.#r[c],!p){for(let f in i.#r)if(f.length>1&&f!==Z&&f!==q)throw V;p=i.#r[c]=new Rt}i=p}if(i.#t!==void 0)throw V;i.#t=a?-1:r}buildRegExpStr(){let r=Object.keys(this.#r).sort(wa).map(n=>{let o=this.#r[n],a=o.buildRegExpStr();return a===""?"":(typeof o.#e=="number"?`(${n})@${o.#e}`:Lr.has(n)?`\\${n}`:n)+a}).filter(Boolean);return typeof this.#t=="number"&&this.#t!==-1&&r.unshift(`#${this.#t}`),r.length===0?"":r.length===1?r[0]:"(?:"+r.join("|")+")"}};var At=class{#t={varIndex:0};#e=new Fr;#r=0;paths=_();insert(e,t){if(t){this.#e.insert(e.split(""),0,[],this.#t,!0);return}let r=[],n=[],o=e;for(let i=0;;){let s=!1;if(o=o.replace(/\{[^}]+\}/g,l=>{let c=`@\\${i}`;return n[i]=[c,l],i++,s=!0,c}),!s)break}let a=o.match(/(?::[^\/]+)|(?:\/\*$)|./g)||[];for(let i=n.length-1;i>=0;i--){let[s]=n[i];for(let l=a.length-1;l>=0;l--)if(a[l].indexOf(s)!==-1){a[l]=a[l].replace(s,n[i][1]);break}}this.#e.insert(a,this.#r,r,this.#t,!1),this.paths[e]=[this.#r++,r]}buildRegExp(){let e=this.#e.buildRegExpStr();if(e==="")return[/^$/,[],[]];let t=0,r=[],n=[];return e=e.replace(/#(\d+)|@(\d+)|\.\*\$/g,(o,a,i)=>a!==void 0?(r[++t]=Number(a),"$()"):(i!==void 0&&(n[Number(i)]=++t),"")),[new RegExp(`^${e}`),r,n]}};var zr=_();function Hr(e){return zr[e]??=new RegExp(`^${e.replace(/\/:[^/{}]+(?:\{\[\^\/]\+})?(?=[/{]|$)|\/?\*$|([.\\+*[^\]$()?{}|])/g,(t,r)=>r?`\\${r}`:t==="/*"?q:t==="*"?Z:`/:${pe}`)}$`)}function ze(e,t){for(let r of Object.keys(e).sort((n,o)=>o.length-n.length))if(Hr(r).test(t))return[...e[r]]}var He=class{name="RegExpRouter";#t;#e;#r;constructor(){this.#t={[k]:_()},this.#e={[k]:_()},this.#r={[k]:new At}}#a(e,t){try{this.#r[e].insert(t,!/\*|\/:/.test(t))}catch(r){throw r===V?new Le(t):r}}add(e,t,r){let n=this.#t,o=this.#e;if(!n)throw new Error(Ne);if(!n[e]){this.#r[e]=new At;for(let s of[n,o]){s[e]=_();for(let l in s[k])s[e][l]=[...s[k][l]],this.#a(e,l)}}t==="/*"&&(t="*");let a=e===k?Object.keys(n):[e];if(/\*$/.test(t)){let s=Hr(t);for(let l of a)n[l][t]||(this.#a(l,t),n[l][t]=ze(n[l],t)||ze(n[k],t)||[]);for(let l of[n,o])for(let c of a)for(let u in l[c])s.test(u)&&l[c][u].push([r,t]);return}let i=Oe(t)||[t];for(let s of i)for(let l of a)o[l][s]||(this.#a(l,s),o[l][s]=ze(n[l],s)||ze(n[k],s)||[]),o[l][s].push([r,s])}match=Tt;buildAllMatchers(){let e=_();for(let t of Object.keys(this.#e))e[t]=this.#n(t);return this.#t=this.#e=this.#r=void 0,zr=_(),e}#n(e){let t=this.#t[e],r=this.#e[e],n=this.#r[e],o=_(),a=[],[i,s,l]=n.buildRegExp();for(let c of[t,r])for(let u in c){let p=c[u],f=n.paths[u];if(!f){o[u]=[p.map(([d])=>[d,_()]),Fe];continue}a[f[0]]=p.map(([d,m])=>[d,n.paths[m][1].reduceRight((w,[y],h)=>(w[y]=l[f[1][h][1]],w),_())])}return[i,s.map(c=>a[c]),o]}};var _t=class{name="SmartRouter";#t=[];#e=[];constructor(e){this.#t=e.routers}add(e,t,r){if(!this.#e)throw new Error(Ne);this.#e.push([e,t,r])}match(e,t){if(!this.#e)throw new Error("Fatal error");let r=this.#t,n=this.#e,o=r.length,a=0,i;for(;a<o;a++){let s=r[a];try{for(let l=0,c=n.length;l<c;l++)s.add(...n[l]);i=s.match(e,t)}catch(l){if(l instanceof Le)continue;throw l}this.match=s.match.bind(s),this.#t=[s],this.#e=void 0;break}if(a===o)throw new Error("Fatal error");return this.name=`SmartRouter + ${this.activeRouter.name}`,i}get activeRouter(){if(this.#e||this.#t.length!==1)throw new Error("No active router has been determined yet.");return this.#t[0]}};var kt=_(),ya=0,qr=class jr{#t=[];#e=_();#r=[];#a;#n=kt;insert(t,r,n){let o=this,a=Cr(r),i=new Set,s=0;for(let l of a){let c=a[++s],u=Tr(l,c)||(c===void 0&&l&&l.indexOf("*")===l.length-1?l:null),p=Array.isArray(u),f=p?u[0]:u||l,d=o.#e[f]||=new jr;u&&!d.#a&&(d.#a=u,o.#r.push(d)),o=d,p&&i.add(u[1])}o.#t.push({[t]:{handler:n,possibleKeys:[...i],score:++ya}})}#o(t,r,n,o,a){for(let i=0,s=r.#t.length;i<s;i++){let l=r.#t[i],c=l[n]||l[k];if(c){c.params=_(),t.push(c);for(let u=0,p=c.possibleKeys.length;u<p;u++){let f=c.possibleKeys[u];c.params[f]=a?.[f]&&!u?a[f]:o[f]??a?.[f]}}}}search(t,r){let n=[];this.#n=kt;let a=[this],i=yt(r),s=[],l=i.length,c=null;for(let u=0;u<l;u++){let p=i[u],f=u===l-1,d=[];for(let w=0,y=a.length;w<y;w++){let h=a[w],b=h.#e[p];b&&(b.#n=h.#n,f?(b.#e["*"]&&this.#o(n,b.#e["*"],t,h.#n),this.#o(n,b,t,h.#n)):d.push(b));for(let v of h.#r){let S=v.#a,T=h.#n===kt?{}:{...h.#n};if(typeof S=="string"){(S==="*"||p.startsWith(S.slice(0,-1)))&&(this.#o(n,v,t,h.#n),S==="*"&&(v.#n=T,d.push(v)));continue}let[,C,E]=S;if(!(!p&&E===!0)){if(E!==!0){if(!c){c=[];let N=r[0]==="/"?1:0;for(let L=0;L<l;L++)c[L]=N,N+=i[L].length+1}let R=r.slice(c[u]),I=E.exec(R);if(I){T[C]=I[0],this.#o(n,v,t,h.#n,T),I[0].length===R.length&&v.#e["*"]&&this.#o(n,v.#e["*"],t,h.#n,T);for(let N in v.#e){v.#n=T;let L=I[0].match(/\//g)?.length??0;(s[L]||=[]).push(v);break}continue}}(E===!0||E.test(p))&&(T[C]=p,f?(this.#o(n,v,t,T,h.#n),v.#e["*"]&&this.#o(n,v.#e["*"],t,T,h.#n)):(v.#n=T,d.push(v)))}}}let m=s.shift();a=m?d.concat(m):d}return n[1]&&n.sort((u,p)=>u.score-p.score),[n.map(({handler:u,params:p})=>[u,p])]}};var Dt=class{name="TrieRouter";#t=new qr;add(e,t,r){for(let n of Oe(t)||[t])this.#t.insert(e,n,r)}match(e,t){return this.#t.search(e,t)}};var Pt=class extends Or{constructor(e={}){super(e),this.router=e.router??new _t({routers:[new He,new Dt]})}};var qe="filebox_admin";var va="file:",Ea="thumb:",M=e=>`${va}${e}`,Q=e=>`${Ea}${e}`,j={upload:{bucket:"upload",max:10,message:"\u4E0A\u4F20\u8FC7\u4E8E\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5"},login:{bucket:"login",max:5,message:"\u5C1D\u8BD5\u6B21\u6570\u8FC7\u591A\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5"},lookup:{bucket:"lookup",max:5,message:"\u67E5\u8BE2\u5931\u8D25\u6B21\u6570\u8FC7\u591A\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5"}},g={codeFormat:"\u53D6\u4EF6\u7801\u5FC5\u987B\u4E3A 5 \u4F4D\u6570\u5B57",codeTaken:"\u53D6\u4EF6\u7801\u5DF2\u88AB\u5360\u7528",codeGenerateFailed:"\u65E0\u6CD5\u751F\u6210\u552F\u4E00\u53D6\u4EF6\u7801",uploadMissing:"\u4E0A\u4F20\u4EFB\u52A1\u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F",uploadPartInvalid:"\u65E0\u6548\u7684\u5206\u7247\u5E8F\u53F7",uploadPartTooLarge:"\u5206\u7247\u5927\u5C0F\u8D85\u51FA\u9650\u5236",uploadPartMismatch:"\u5206\u7247\u5927\u5C0F\u4E0E\u58F0\u660E\u4E0D\u4E00\u81F4",uploadPartMissing:e=>`\u7F3A\u5C11\u7B2C ${e} \u7247\uFF0C\u8BF7\u5148\u4E0A\u4F20`,uploadSizeMismatch:(e,t)=>`\u6587\u4EF6\u5927\u5C0F\u4E0E\u58F0\u660E\u4E0D\u4E00\u81F4\uFF08${e} \u2260 ${t}\uFF09`,turnstileRequired:"\u8BF7\u5148\u5B8C\u6210\u4EBA\u673A\u6821\u9A8C",turnstileFailed:"\u4EBA\u673A\u6821\u9A8C\u672A\u901A\u8FC7\uFF0C\u8BF7\u91CD\u8BD5",uploadDisabled:"\u6E38\u5BA2\u4E0A\u4F20\u5DF2\u5173\u95ED\uFF0C\u8BF7\u5148\u767B\u5F55",storageUnconfigured:"\u5B58\u50A8\u670D\u52A1\u672A\u914D\u7F6E",bodyRequired:"\u8BF7\u6C42\u4F53\u4E0D\u80FD\u4E3A\u7A7A",bodyTooLarge:e=>`\u8BF7\u6C42\u4F53\u8FC7\u5927\uFF0C\u6700\u5927\u652F\u6301 ${e}KB`,notFound:"\u6587\u4EF6\u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F",maxExceeded:"\u5DF2\u8FBE\u6700\u5927\u4E0B\u8F7D\u6B21\u6570",thumbExists:"\u7F29\u7565\u56FE\u5DF2\u5B58\u5728",thumbEmpty:"\u7F29\u7565\u56FE\u4E3A\u7A7A",thumbTooLarge:"\u7F29\u7565\u56FE\u8FC7\u5927",thumbNotWebp:"\u7F29\u7565\u56FE\u5FC5\u987B\u662F WEBP",textEmpty:"\u6587\u672C\u5185\u5BB9\u4E0D\u80FD\u4E3A\u7A7A",textTooLong:e=>`\u6587\u672C\u8FC7\u957F\uFF0C\u6700\u5927\u652F\u6301 ${e}KB`,invalidFileSize:"\u65E0\u6548\u7684\u6587\u4EF6\u5927\u5C0F",passwordWrong:"\u5BC6\u7801\u9519\u8BEF",passwordUnconfigured:"\u672A\u914D\u7F6E\u7BA1\u7406\u5458\u5BC6\u7801\uFF1A\u8BF7\u5148\u914D\u7F6E ADMIN_PASSWORD",quotaExceeded:(e,t)=>`\u5B58\u50A8\u914D\u989D\u4E0D\u8DB3\uFF08\u5DF2\u7528 ${e}MB / \u4E0A\u9650 ${t}MB\uFF09`,operationFailed:"\u64CD\u4F5C\u5931\u8D25",internal:"\u670D\u52A1\u5668\u5185\u90E8\u9519\u8BEF"},x=class extends Error{constructor(r,n){super(n);this.status=r}status},Kr=e=>e instanceof x,je=(e,t=500)=>Kr(e)?e.status:t,Se=(e,t)=>Kr(e)?e.message:(console.error(JSON.stringify({event:"unexpected_error",error:String(e)})),t);function Mt(){let e=new Uint8Array(1),t="";for(;t.length<5;)crypto.getRandomValues(e),e[0]<250&&(t+=(e[0]%10).toString());return t}var K=e=>new RegExp("^\\d{5}$").test(e);function A(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Gr(e,t="\u672A\u547D\u540D"){let r=e??t;try{r=decodeURIComponent(r)}catch{}return r=r.replace(/[\u0000-\u001f\u007f/\\]/g,"").trim().slice(0,200),r||t}function Wr(e){return(e??"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,120)||"application/octet-stream"}function Xr(e,t=50){let r=e.replace(/\s+/g," ");return r.slice(0,t)+(r.length>t?"\u2026":"")}function ee(e){return e>=1024**3?`${(e/1024**3).toFixed(1)} GB`:e>=1024**2?`${(e/1024**2).toFixed(1)} MB`:e>=1024?`${(e/1024).toFixed(1)} KB`:`${e} B`}var Yr=e=>new x(413,`\u6587\u4EF6\u8FC7\u5927\uFF0C\u6700\u5927 ${Math.floor(e/1024/1024)}MB`);function $(e){return e.get("x-fcb-client-ip")??e.get("eo-connecting-ip")??e.get("cf-connecting-ip")??e.get("x-real-ip")??e.get("x-forwarded-for")?.split(",")[0]?.trim()??""}var Sa=1e5,Ca=new TextEncoder().encode("filebox-admin-v1");async function It(e){let t=await crypto.subtle.importKey("raw",new TextEncoder().encode(e),"PBKDF2",!1,["deriveBits"]),r=await crypto.subtle.deriveBits({name:"PBKDF2",salt:Ca,iterations:Sa,hash:"SHA-256"},t,256);return Array.from(new Uint8Array(r)).map(n=>n.toString(16).padStart(2,"0")).join("")}function Bt(e,t){if(e.length!==t.length)return!1;let r=new TextEncoder,n=r.encode(e),o=r.encode(t),a=0;for(let i=0;i<n.length;i++)a|=n[i]^o[i];return a===0}function Ee(e,t){let r=typeof e=="number"?e:parseInt(String(e??""),10);return Number.isFinite(r)?Math.trunc(r):t}function Ke(e,t,r){let n=Ee(e,t);return n<1?t:Math.min(n,r)}function Jr(e,t){if(!e)return null;let r=/^bytes=(\d*)-(\d*)$/i.exec(e.trim());if(!r)return null;let[,n,o]=r;if(!n&&!o)return null;if(t<=0)return"unsatisfiable";if(!n){let s=Number(o);if(!Number.isSafeInteger(s)||s<0)return null;if(s===0)return"unsatisfiable";let l=Math.max(0,t-s);return{offset:l,length:t-l}}let a=Number(n);if(!Number.isSafeInteger(a))return null;if(a>=t)return"unsatisfiable";let i;if(o==="")i=t-1;else{let s=Number(o);if(!Number.isSafeInteger(s)||s<a)return null;i=Math.min(s,t-1)}return{offset:a,length:i-a+1}}function fe(e){return`attachment; filename="${e.replace(/[^\x20-\x7e]/g,"_").replace(/["\\]/g,"_")||"download"}"; filename*=UTF-8''${encodeURIComponent(e)}`}function Ut(e,t){let r=e.expire_value,n=e.expire_style,o=e.max_downloads,a=r==null||r===""?t.defaultExpireDays:Ee(r,t.defaultExpireDays),i=Math.min(1e6,Math.max(1,a||t.defaultExpireDays)),s=typeof n=="string"?n:"day",l=Date.now(),c=36500*864e5,u,p=-1;s==="minute"?u=l+Math.min(Math.max(1,i*6e4),c):s==="hour"?u=l+Math.min(Math.max(1,i*36e5),c):s==="forever"?u=l+c:s==="count"?(u=l+30*864e5,p=Math.min(i,1e6)):u=l+Math.min(Math.max(1,i*864e5),c);let f=Ee(o,-1);return f>=0&&(p=Math.min(f,1e6)),{expireAt:u,maxDownloads:p}}var Zr="INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value";function B(e){return e?.results??[]}function We(e){let t={};for(let r of e)t[r.key]=r.value;return t}function Qr(e){return e==="oss"?"oss":"r2"}function Ta(e){return e==="multipart"?"multipart":"single"}function me(e){return{id:e.id,code:e.code,filename:e.name,size:e.size,mimeType:e.mime,expireAt:new Date(e.expire_at).toISOString(),downloadCount:e.downloads,maxDownloads:e.max_downloads,createdAt:new Date(e.created_at).toISOString(),clientIp:e.ip,isText:e.is_text===1,hasThumb:e.has_thumb===1,storage:Qr(e.storage),textBody:e.text_body}}function $t(e){return{id:e.id,code:e.code,filename:e.name,size:e.size,mimeType:e.mime,expireAt:e.expire_at,maxDownloads:e.max_downloads,createdAt:e.created_at,expiresAt:e.expires_at,clientIp:e.ip,storage:Qr(e.storage),partSize:e.part_size,totalParts:e.total_parts,remoteUploadId:e.remote_upload_id,mode:Ta(e.mode)}}function Ot(e){return/UNIQUE|constraint/i.test(String(e))}async function en(e,t){if(!t.length)return{};let r=t.map(()=>"?").join(","),n=await e.prepare(`SELECT key, value FROM settings WHERE key IN (${r})`).bind(...t).all();return We(n.results??[])}async function Nt(e,t){return(await e.prepare("SELECT value FROM settings WHERE key = ?").bind(t).first())?.value??null}async function Xe(e,t,r){await e.prepare(Zr).bind(t,r).run()}async function tn(e,t){t.length&&await e.batch(t.map(({key:r,value:n})=>e.prepare(Zr).bind(r,n)))}async function rn(e,t,r){let n=Date.now();return((await e.prepare(`INSERT INTO settings(key, value) VALUES(?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value
       WHERE CAST(settings.value AS INTEGER) <= ?`).bind(t,String(n),n-r).run()).meta.changes??0)>0}function nn(e,t){return`${e}:${t||"unknown"}`}async function on(e,t,r,n,o){let a=nn(t,r),i=Date.now(),s=i+o;return((await e.prepare(`INSERT INTO rate_limits(key, count, reset_at) VALUES(?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
       RETURNING count`).bind(a,s,i,i,s).first())?.count??0)<=n}async function an(e,t,r,n){let o=r.map(()=>"?").join(","),a=Date.now(),i=[e.prepare("SELECT * FROM files WHERE code = ? AND expire_at > ?").bind(t,a),e.prepare(`SELECT key, value FROM settings WHERE key IN (${o})`).bind(...r)];n&&i.push(e.prepare(`UPDATE files SET downloads = downloads + 1
           WHERE code = ? AND expire_at > ? AND is_text = 1 AND (max_downloads < 0 OR downloads < max_downloads)
           RETURNING downloads`).bind(t,a));let s=await e.batch(i),l=B(s[0])[0],c=n?B(s[2]).length>0:!1;return{file:l?me(l):null,settings:We(B(s[1])),counted:c}}async function re(e,t){let r=await e.prepare("SELECT * FROM files WHERE code = ? AND expire_at > ?").bind(t,Date.now()).first();return r?me(r):null}async function sn(e,t){let r=await e.prepare("SELECT * FROM files WHERE id = ?").bind(t).first();return r?me(r):null}async function Lt(e,t,r=""){let n=Date.now();return!!await e.prepare(`SELECT 1 AS hit FROM files WHERE code = ? AND expire_at > ?
       UNION ALL
       SELECT 1 AS hit FROM uploads WHERE code = ? AND expires_at > ? AND id <> ?
       LIMIT 1`).bind(t,n,t,n,r).first()}async function ln(e,t,r,n){let o=Date.now(),a=nn(r.bucket,r.ip),i=o+r.windowMs,s=n>0,l=s?" AND (SELECT COALESCE(SUM(size), 0) FROM files WHERE expire_at > ?) + ? <= ?":"",c=e.prepare(`INSERT INTO uploads(id, code, name, size, mime, expire_at, max_downloads, created_at, expires_at, ip, storage, part_size, total_parts, remote_upload_id, mode)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM files WHERE code = ? AND expire_at > ?)
         AND NOT EXISTS (SELECT 1 FROM uploads WHERE code = ? AND expires_at > ?)
         AND (SELECT count FROM rate_limits WHERE key = ?) <= ?${l}`).bind(t.id,t.code,t.filename,t.size,t.mimeType,t.expireAt,t.maxDownloads,t.createdAt,t.expiresAt,t.clientIp,t.storage,t.partSize,t.totalParts,t.remoteUploadId,t.mode,t.code,o,t.code,o,a,r.max,...s?[o,t.size,n]:[]),u;try{u=await e.batch([e.prepare("SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?").bind(o),e.prepare(`INSERT INTO rate_limits(key, count, reset_at) VALUES(?, 1, ?)
           ON CONFLICT(key) DO UPDATE SET
             count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
             reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
           RETURNING count`).bind(a,i,o,o,i),e.prepare("DELETE FROM files WHERE code = ? AND expire_at <= ?").bind(t.code,o),e.prepare("DELETE FROM uploads WHERE code = ? AND expires_at <= ?").bind(t.code,o),c])}catch(m){if(Ot(m))return{status:"conflict"};throw m}if(Number(u[4]?.meta?.changes??0)>0)return{status:"ok"};let f=Number(B(u[1])[0]?.count??0),d=Number(B(u[0])[0]?.used??0);return f>r.max?{status:"rate"}:s&&d+t.size>n?{status:"quota",used:d}:{status:"conflict"}}async function Ft(e,t){let r=await e.prepare("SELECT * FROM uploads WHERE id = ?").bind(t).first();return r?$t(r):null}async function cn(e,t){await e.prepare("DELETE FROM uploads WHERE id = ?").bind(t).run()}async function un(e,t,r){let n=Date.now();try{let o=await e.batch([e.prepare("DELETE FROM files WHERE code = ? AND expire_at <= ?").bind(t.code,n),e.prepare(`INSERT INTO files(code, name, size, mime, expire_at, max_downloads, downloads, created_at, ip, is_text, has_thumb, storage, text_body)
           SELECT ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ''
           WHERE EXISTS (SELECT 1 FROM uploads WHERE id = ?)`).bind(t.code,r.filename,r.size,r.mimeType,t.expireAt,t.maxDownloads,n,t.clientIp,r.hasThumb?1:0,t.storage,t.id),e.prepare("DELETE FROM uploads WHERE id = ?").bind(t.id)]);if(Number(o[1]?.meta?.changes??0)===0)throw new x(409,g.uploadMissing)}catch(o){throw Ot(o)?new x(409,g.codeTaken):o}}async function dn(e,t){let r=Date.now();try{await e.batch([e.prepare("DELETE FROM files WHERE code = ? AND expire_at <= ?").bind(t.code,r),e.prepare(`INSERT INTO files(code, name, size, mime, expire_at, max_downloads, downloads, created_at, ip, is_text, has_thumb, storage, text_body)
           VALUES(?, ?, ?, 'text/plain', ?, ?, 0, ?, ?, 1, 0, ?, ?)`).bind(t.code,t.filename,t.size,t.expireAt,t.maxDownloads,r,t.clientIp,t.storage,t.text)])}catch(n){throw Ot(n)?new x(409,g.codeTaken):n}}async function pn(e,t){let r=await e.prepare(`UPDATE files SET downloads = downloads + 1
       WHERE code = ? AND expire_at > ? AND (max_downloads < 0 OR downloads < max_downloads)
       RETURNING *`).bind(t,Date.now()).first();return r?me(r):null}async function fn(e,t){return((await e.prepare("UPDATE files SET has_thumb = 1 WHERE code = ? AND has_thumb = 0 AND expire_at > ?").bind(t,Date.now()).run()).meta.changes??0)>0}async function mn(e,t){await e.prepare("DELETE FROM files WHERE id = ?").bind(t).run()}async function hn(e,t){if(!t.length)return;let r=t.map(n=>e.prepare("DELETE FROM files WHERE code = ?").bind(n));for(let n=0;n<r.length;n+=50)await e.batch(r.slice(n,n+50))}async function gn(e,t=100){return((await e.prepare("SELECT * FROM files WHERE expire_at <= ? ORDER BY expire_at ASC LIMIT ?").bind(Date.now(),t).all()).results??[]).map(me)}function Ra(e){let t=[],r=[];if(e.keyword){let a=e.keyword.replace(/[\\%_]/g,"\\$&");t.push("(name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\')"),r.push(`%${a}%`,`%${a}%`)}if(e.dateFrom){let a=Date.parse(`${e.dateFrom}T00:00:00Z`);Number.isFinite(a)&&(t.push("created_at >= ?"),r.push(a))}if(e.dateTo){let a=Date.parse(`${e.dateTo}T23:59:59Z`);Number.isFinite(a)&&(t.push("created_at <= ?"),r.push(a))}let n=t.length?` WHERE ${t.join(" AND ")}`:"",o={newest:"created_at DESC, id DESC",oldest:"created_at ASC, id ASC",largest:"size DESC, id DESC",smallest:"size ASC, id ASC",mostDownloaded:"downloads DESC, id DESC",leastDownloaded:"downloads ASC, id ASC"};return{whereSql:n,params:r,order:o[e.sort]||o.newest}}async function zt(e,t,r,n,o,a){let{whereSql:i,params:s,order:l}=Ra(n),c=(Math.max(1,t)-1)*r,u=o.map(()=>"?").join(","),[p,f,d,m,w]=await e.batch([e.prepare(`SELECT key, value FROM settings WHERE key IN (${u})`).bind(...o),e.prepare("SELECT value FROM settings WHERE key = ?").bind(a),e.prepare(`SELECT COUNT(*) AS n FROM files${i}`).bind(...s),e.prepare(`SELECT * FROM files${i} ORDER BY ${l} LIMIT ? OFFSET ?`).bind(...s,r,c),e.prepare("SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?").bind(Date.now())]);return{settings:We(B(p)),session:B(f)[0]?.value??null,files:B(m).map(me),total:Number(B(d)[0]?.n??0),used:Number(B(w)[0]?.used??0)}}async function xn(e,t,r){let n=t.map(()=>"?").join(","),[o,a,i]=await e.batch([e.prepare(`SELECT key, value FROM settings WHERE key IN (${n})`).bind(...t),e.prepare("SELECT value FROM settings WHERE key = ?").bind(r),e.prepare("SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?").bind(Date.now())]);return{settings:We(B(o)),session:B(a)[0]?.value??null,used:Number(B(i)[0]?.used??0)}}async function bn(e){return(await e.prepare("SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?").bind(Date.now()).first())?.used??0}async function wn(e,t=50){return((await e.prepare("SELECT * FROM uploads WHERE expires_at <= ? ORDER BY expires_at ASC LIMIT ?").bind(Date.now(),t).all()).results??[]).map($t)}async function Ye(e,t,r){let o=await(r===void 0?e.prepare("DELETE FROM uploads WHERE id = ? RETURNING *").bind(t):e.prepare("DELETE FROM uploads WHERE id = ? AND expires_at <= ? RETURNING *").bind(t,r)).first();return o?$t(o):null}var Vr="session_secret",Ge="";async function Ht(e){if(Ge)return Ge;let t=await Nt(e,Vr);if(t&&t.length>=32)return Ge=t,t;let r=new Uint8Array(new ArrayBuffer(32));crypto.getRandomValues(r);let n=Array.from(r).map(o=>o.toString(16).padStart(2,"0")).join("");return await Xe(e,Vr,n),Ge=n,n}async function yn(e){await e.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").bind(Date.now()).run()}var U={maxSize:"max_file_size",defaultExpireDays:"default_expire_days",openUpload:"open_upload",maxTotalStorage:"max_total_storage",turnstileEnabled:"turnstile_enabled",wallpaperUrl:"wallpaper_url"},oe=Object.values(U),_a=6e4,ne=null;function Sn(e){let t=e.trim();if(!t||t.length>500)return"";let r;try{r=new URL(t)}catch{return""}return r.protocol!=="http:"&&r.protocol!=="https:"?"":r.href.replace(/["'()\\<>\s]/g,n=>"%"+n.charCodeAt(0).toString(16).toUpperCase().padStart(2,"0"))}function he(e){return{maxSize:Ke(e[U.maxSize],314572800,1073741824),defaultExpireDays:Ke(e[U.defaultExpireDays],7,3650),openUpload:(e[U.openUpload]??"1")!=="0",maxTotalStorage:Ke(e[U.maxTotalStorage],0,0xa0000000000),turnstileEnabled:(e[U.turnstileEnabled]??"0")==="1",wallpaperUrl:Sn(e[U.wallpaperUrl]??"")}}async function D(e){let t=Date.now();if(ne&&t-ne.at<_a)return ne.value;try{let r=await en(e.DB,oe),n=he(r);return ne={at:t,value:n},n}catch(r){if(ne)return ne.value;throw r}}async function Cn(e,t){let r=[];if(t.maxSize!==void 0&&Number.isFinite(t.maxSize)&&r.push({key:U.maxSize,value:String(Math.min(Math.max(1,Math.trunc(t.maxSize)),1073741824))}),t.defaultExpireDays!==void 0&&Number.isFinite(t.defaultExpireDays)&&r.push({key:U.defaultExpireDays,value:String(Math.min(Math.max(1,Math.trunc(t.defaultExpireDays)),3650))}),t.openUpload!==void 0&&r.push({key:U.openUpload,value:t.openUpload?"1":"0"}),t.maxTotalStorage!==void 0&&Number.isFinite(t.maxTotalStorage)){let n=Math.min(Math.max(0,Math.trunc(t.maxTotalStorage)),0xa0000000000);r.push({key:U.maxTotalStorage,value:String(n)})}return t.turnstileEnabled!==void 0&&r.push({key:U.turnstileEnabled,value:t.turnstileEnabled?"1":"0"}),t.wallpaperUrl!==void 0&&r.push({key:U.wallpaperUrl,value:Sn(t.wallpaperUrl)}),await tn(e.DB,r),ne=null,D(e)}var Tn=':root{--font-display: "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, system-ui, sans-serif;--font-body: "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, system-ui, sans-serif;--font-mono: "SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, monospace;--color-paper: rgb(245 245 247);--color-paper-2: rgb(255 255 255);--color-paper-3: rgb(244 244 245);--color-rule: rgb(228 228 231);--color-rule-strong: rgb(161 161 170);--color-muted: rgb(113 113 122);--color-ink: rgb(24 24 27);--color-ink-2: rgb(82 82 91);--color-accent: rgb(24 24 27);--color-accent-hover: rgb(63 63 70);--color-accent-soft: rgb(24 24 27 / .06);--color-accent-contrast: rgb(255 255 255);--color-focus: rgb(113 113 122);--focus-ring: rgb(24 24 27 / .2);--color-danger: rgb(220 38 38);--surface-glass: rgb(255 255 255 / .78);--border-glass: rgb(255 255 255 / .7);--shadow-panel: 0 24px 70px -28px rgb(24 24 27 / .18);--hairline: linear-gradient(90deg, transparent, rgb(255 255 255 / .85), transparent);--radius: 8px;--radius-control: 12px;--radius-card: 2rem;--ease-out: cubic-bezier(.16, 1, .3, 1);--dur-micro: .12s;--dur-short: .22s;--dur-long: .42s;color-scheme:light}@media(prefers-color-scheme:dark){:root{--color-paper: rgb(16 16 18);--color-paper-2: rgb(24 24 27);--color-paper-3: rgb(39 39 42);--color-rule: rgb(63 63 70);--color-rule-strong: rgb(113 113 122);--color-muted: rgb(113 113 122);--color-ink: rgb(228 228 231);--color-ink-2: rgb(161 161 170);--color-accent: rgb(244 244 245);--color-accent-hover: rgb(212 212 216);--color-accent-soft: rgb(244 244 245 / .1);--color-accent-contrast: rgb(9 9 11);--color-focus: rgb(161 161 170);--focus-ring: rgb(244 244 245 / .26);--color-danger: rgb(248 113 113);--surface-glass: rgb(24 24 27 / .82);--border-glass: rgb(255 255 255 / .1);--shadow-panel: 0 24px 80px -32px rgb(255 255 255 / .18);--hairline: linear-gradient(90deg, transparent, rgb(255 255 255 / .2), transparent);color-scheme:dark}}*,*:before,*:after{margin:0;padding:0;box-sizing:border-box}[hidden]{display:none!important}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}html,body{background-color:var(--color-paper)}html{-webkit-text-size-adjust:100%}body{-webkit-tap-highlight-color:transparent;font-family:var(--font-body);background-color:var(--color-paper);color:var(--color-ink);min-height:100vh;line-height:1.6;-webkit-font-smoothing:antialiased;transition:background-color .7s var(--ease-out),color .7s var(--ease-out)}::selection{background:var(--color-accent-soft)}body.bg-ready{background-image:url(https://t.alcy.cc/ycy);background-size:cover;background-position:center;background-attachment:fixed;background-repeat:no-repeat}@media(max-width:640px){body.bg-ready{background-image:none}}.container{max-width:460px;margin:0 auto;padding:40px 16px calc(64px + env(safe-area-inset-bottom,0px))}.container.container-wide{max-width:720px}.card{position:relative;background:var(--surface-glass);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);border-radius:var(--radius-card);padding:32px 28px;border:1px solid var(--border-glass);box-shadow:var(--shadow-panel);overflow:hidden;animation:cardIn var(--dur-long) var(--ease-out) both}.card:before{content:"";position:absolute;inset:0 0 auto;height:1px;background:var(--hairline);pointer-events:none}.card+.card{margin-top:16px}@keyframes cardIn{0%{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}.header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:28px;padding-top:8px}.header h1{font-family:var(--font-display);font-size:22px;font-weight:600;color:var(--color-ink);letter-spacing:-.4px}.header p{font-size:13px;color:var(--color-ink-2);margin-top:4px}.header-actions{display:flex;align-items:center;gap:4px;flex-shrink:0}.header-actions a{font-size:13px;color:var(--color-ink-2);text-decoration:none;padding:6px 12px;border-radius:var(--radius-control);transition:background var(--dur-short) var(--ease-out),color var(--dur-short) var(--ease-out);white-space:nowrap}.header-actions a:hover{background:var(--color-paper-3);color:var(--color-ink)}.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:11px 18px;border:none;border-radius:var(--radius-control);font-size:14px;font-family:var(--font-body);font-weight:600;cursor:pointer;transition:background var(--dur-short) var(--ease-out),color var(--dur-short) var(--ease-out),border-color var(--dur-short) var(--ease-out),opacity var(--dur-short) var(--ease-out),transform var(--dur-micro) var(--ease-out);text-decoration:none;line-height:1}.btn:focus-visible{outline:3px solid var(--color-focus);outline-offset:3px;transition:none}.btn-primary,.btn-warm{background:var(--color-accent);color:var(--color-accent-contrast);width:100%}.btn-primary:hover,.btn-warm:hover{background:var(--color-accent-hover)}.btn-primary:active,.btn-warm:active{background:var(--color-accent-hover);transform:scale(.98)}.btn-primary:disabled{opacity:.5;cursor:not-allowed}.btn-secondary{background:transparent;color:var(--color-ink);border:1px solid var(--color-rule-strong);width:100%}.btn-secondary:hover{background:var(--color-paper-3);border-color:var(--color-ink)}.btn-auto{width:auto;padding:10px 20px;white-space:nowrap}.btn-danger{color:var(--color-danger);font-size:13px;text-decoration:none;padding:6px 10px;border:none;background:none;cursor:pointer;border-radius:var(--radius);white-space:nowrap;line-height:1.2;transition:background var(--dur-short) var(--ease-out)}.btn-danger:hover{background:var(--color-accent-soft)}.input{width:100%;padding:10px 14px;border:1px solid var(--color-rule);border-radius:var(--radius-control);font-size:16px;font-family:var(--font-body);outline:none;transition:border-color var(--dur-short) var(--ease-out),box-shadow var(--dur-short) var(--ease-out);background:var(--color-paper-2);color:var(--color-ink)}.input::placeholder{color:var(--color-muted)}.input:hover{border-color:var(--color-rule-strong)}.input:focus{border-color:var(--color-focus);box-shadow:0 0 0 3px var(--color-accent-soft)}.input:disabled{opacity:.55}.input-group{margin-bottom:14px}.input-group label{display:block;font-size:13px;font-weight:500;color:var(--color-ink-2);margin-bottom:5px}textarea.input{resize:vertical;min-height:120px;line-height:1.5}select.input{appearance:none;padding-right:32px;cursor:pointer}.hint{font-size:12px;color:var(--color-muted);font-weight:400}.tabs{display:flex;gap:0;margin-bottom:20px;border-bottom:1px solid var(--color-rule)}.tab{flex:1;text-align:center;padding:9px 0;font-size:14px;font-weight:600;color:var(--color-ink-2);cursor:pointer;border:none;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;font-family:var(--font-body);transition:color var(--dur-short) var(--ease-out),border-color var(--dur-short) var(--ease-out)}.tab:hover{color:var(--color-ink)}.tab.active{color:var(--color-ink);border-bottom-color:var(--color-ink)}.tab-panel{display:none}.tab-panel.active{display:block}.progress-meta{display:flex;justify-content:space-between;gap:10px;font-family:var(--font-mono);font-size:11px;color:var(--color-muted);font-variant-numeric:tabular-nums;margin-top:6px}.file-icon{width:56px;height:56px;background:var(--color-accent);color:var(--color-accent-contrast);border-radius:var(--radius-control);display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;align-self:center}.file-list-item{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--color-paper-2);border-radius:var(--radius-control);margin-bottom:6px;border:1px solid var(--color-rule);transition:background var(--dur-short) var(--ease-out),border-color var(--dur-short) var(--ease-out)}.file-list-item:hover{background:var(--color-paper-3);border-color:var(--color-rule-strong)}.file-list-item .fname{font-size:13px;font-weight:500;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}a.fname{color:inherit;text-decoration:none}a.fname:hover{text-decoration:underline;text-underline-offset:2px}.fmetas{display:grid;grid-template-columns:52px 78px 44px 86px;gap:0 10px;flex:0 0 auto;align-items:center}.file-list-item .fmeta{font-size:12px;font-family:var(--font-mono);color:var(--color-ink-2);white-space:nowrap;font-variant-numeric:tabular-nums}.row-del{margin:0;flex:0 0 auto}.expired{opacity:.4}.tag{font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--color-rule);background:var(--color-paper-3);color:var(--color-ink-2);flex-shrink:0}.empty-hint{text-align:center;color:var(--color-ink-2);padding:20px;font-size:13px}.admin-filters{margin-bottom:16px}.filter-panel{margin-bottom:10px}.filter-panel .extra-body{padding:12px 14px 14px}.filter-panel .filter-bar{margin-bottom:12px}.filter-bar{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) minmax(0,1fr) minmax(0,.9fr);gap:10px 8px;align-items:end;margin-bottom:16px}.filter-bar .input-group{margin:0;min-width:0}.filter-bar .input{height:42px;padding:0 12px}.filter-actions{display:flex;align-items:center;gap:8px}.filter-actions .btn{width:auto;height:42px;padding:0 18px;margin:0}.filter-actions .cleanup-btn{margin-left:auto}.pagination{text-align:center;margin-top:14px;font-size:13px;color:var(--color-ink-2)}.pagination a{color:var(--color-ink);text-decoration:none;margin:0 6px}.pagination a:hover{text-decoration:underline}.footer{text-align:center;margin-top:24px;font-size:12px;color:var(--color-ink-2)}.footer a{color:var(--color-ink-2);text-decoration:none}.footer a:hover{color:var(--color-ink)}.footer a.github-link{display:inline-flex;align-items:center;gap:4px;margin-left:8px}.share-grid{display:flex;gap:32px;align-items:stretch}.share-left{flex:1.5;display:flex;flex-direction:column;min-width:0}.share-right{flex:1;background:var(--color-accent-soft);border:1px solid var(--color-rule);border-radius:1.25rem;padding:24px 16px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.share-title{font-family:var(--font-display);font-size:18px;font-weight:600;color:var(--color-ink);word-break:break-all;margin-bottom:14px}.command-box{background:var(--color-paper-2);border:1px solid var(--color-rule);border-radius:var(--radius-control);padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;margin-bottom:14px;flex-grow:1}.command-text{font-family:var(--font-mono);font-size:13px;line-height:1.7;white-space:pre-wrap;word-break:break-word;max-height:380px;overflow-y:auto;color:var(--color-ink)}.btn-copy-cmd{background:var(--color-accent-soft);color:var(--color-ink);border:1px solid var(--color-rule);border-radius:var(--radius);padding:8px 14px;font-size:12px;font-family:var(--font-body);cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0;align-self:flex-end;transition:background var(--dur-short) var(--ease-out),transform var(--dur-micro) var(--ease-out)}.btn-copy-cmd:hover{background:var(--color-paper-3)}.btn-copy-cmd:active{transform:scale(.96)}.meta-row{font-size:12px;color:var(--color-ink-2);display:flex;gap:12px;flex-wrap:wrap;flex-shrink:0}.meta-row span{display:flex;align-items:center}.meta-row span:after{content:"\\b7";margin-left:12px;color:var(--color-rule-strong)}.meta-row span:last-child:after{display:none}.code-card{width:100%;cursor:pointer;padding:10px 0;border-radius:var(--radius-control);transition:background var(--dur-short) var(--ease-out),transform var(--dur-micro) var(--ease-out)}.code-card:hover{background:var(--color-accent-soft)}.code-card:active{transform:scale(.98)}.code-label{font-size:12px;color:var(--color-ink-2);margin-bottom:8px}.code-value{font-size:38px;font-weight:700;color:var(--color-ink);letter-spacing:6px;font-family:var(--font-mono);line-height:1;font-variant-numeric:tabular-nums}.click-hint{font-size:10px;color:var(--color-muted);margin-top:6px}.share-divider{height:1px;background:var(--color-rule);width:80%;margin:20px 0}.qr-img{width:110px;height:110px;border-radius:10px;border:1px solid var(--color-rule);padding:4px;background:#fff}.qr-title{font-size:12px;color:var(--color-ink-2);margin-top:10px}.share-link-btn{margin-top:14px;width:auto;display:inline-flex;padding:9px 16px;font-size:13px}.dz{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:28px 18px;border:1px dashed var(--color-rule-strong);border-radius:1.25rem;background:var(--color-paper-2);cursor:pointer;transition:border-color var(--dur-short) var(--ease-out),background var(--dur-short) var(--ease-out)}.dz:hover{border-color:var(--color-ink-2)}.dz[data-dragging=true]{border-color:var(--color-ink);background:var(--color-accent-soft)}.dz:focus-visible{outline:3px solid var(--color-focus);outline-offset:3px}.dz-input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.dz-icon{width:40px;height:40px;border-radius:50%;background:var(--color-accent);color:var(--color-accent-contrast);display:inline-flex;align-items:center;justify-content:center;margin-bottom:4px}.dz-title{font-size:14px;font-weight:600;color:var(--color-ink)}.dz-hint{font-size:12px;color:var(--color-ink-2)}.file-chips{display:flex;flex-direction:column;gap:6px;margin-top:10px}.file-chips:empty{display:none}.file-chip{display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--color-rule);border-radius:var(--radius-control);background:var(--color-paper-2);font-size:13px}.file-chip .chip-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.file-chip .chip-size{font-family:var(--font-mono);font-size:12px;color:var(--color-ink-2);font-variant-numeric:tabular-nums}.file-chip .chip-remove{border:none;background:none;cursor:pointer;color:var(--color-muted);font-size:16px;line-height:1;padding:2px 6px;border-radius:var(--radius);transition:background var(--dur-short) var(--ease-out),color var(--dur-short) var(--ease-out)}.file-chip .chip-remove:hover{background:var(--color-paper-3);color:var(--color-ink)}.file-chip.chip-over{border-color:var(--color-danger)}.file-chip.chip-over .chip-size{color:var(--color-danger)}.upload-notice{font-size:13px;line-height:1.6;color:var(--color-danger);margin-top:8px}.field-row{display:flex;gap:12px}.field-row>.input-group{flex:1;min-width:0}.field-row>.input-group:has(.expire-control){flex:1.6}.expire-control{position:relative;display:flex}.expire-control .expire-value{flex:1 1 auto;width:auto;min-width:0;border-top-right-radius:0;border-bottom-right-radius:0;border-right:none;padding-right:34px;appearance:textfield;-moz-appearance:textfield}.expire-control .expire-value::-webkit-outer-spin-button,.expire-control .expire-value::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}.expire-control .expire-unit{flex:0 0 6.25rem;width:6.25rem;border-top-left-radius:0;border-bottom-left-radius:0;border-left:1px solid var(--color-rule)}.stepper{position:absolute;right:calc(6.25rem + 1px);top:1px;bottom:1px;display:flex;flex-direction:column;width:28px;border-left:1px solid var(--color-rule)}.stepper button{flex:1;border:none;background:none;cursor:pointer;color:var(--color-muted);display:flex;align-items:center;justify-content:center;transition:background var(--dur-micro) var(--ease-out),color var(--dur-micro) var(--ease-out)}.stepper button:hover{background:var(--color-paper-3);color:var(--color-ink)}.expire-control[data-style=forever] .expire-value,.expire-control[data-style=forever] .stepper{opacity:.4;pointer-events:none}.expire-control[data-style=count] .expire-unit{color:var(--color-ink)}.extra{border:1px solid var(--color-rule);border-radius:var(--radius-control);background:var(--color-paper-2);margin-bottom:14px}.extra>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;font-size:13px;font-weight:500;color:var(--color-ink-2);border-radius:var(--radius-control);transition:color var(--dur-short) var(--ease-out),background var(--dur-short) var(--ease-out)}.extra>summary::-webkit-details-marker{display:none}.extra>summary:hover{color:var(--color-ink);background:var(--color-paper-3)}.extra>summary:focus-visible{outline:3px solid var(--color-focus);outline-offset:2px}.extra>summary:after{content:"";width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);transition:transform var(--dur-short) var(--ease-out);flex-shrink:0}.extra[open]>summary{border-bottom:1px solid var(--color-rule);border-radius:var(--radius-control) var(--radius-control) 0 0;color:var(--color-ink)}.extra[open]>summary:after{transform:rotate(-135deg)}.extra-body{padding:14px 14px 0}.pickup-form{display:flex;align-items:center;justify-content:space-between;gap:8px}.pickup-form .code-boxes{gap:6px}.code-boxes{display:flex;gap:10px;flex:1;min-width:0}.input-group .code-boxes{flex:0 1 auto;margin-top:4px}#fileCodeBoxes,#textCodeBoxes{width:100%;justify-content:center}.code-box{width:52px;height:60px;flex:0 0 auto;text-align:center;font-family:var(--font-mono);font-size:24px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--color-ink);background:var(--color-paper-2);border:2px solid var(--color-rule-strong);border-radius:var(--radius-control);outline:none;padding:0;transition:border-color var(--dur-short) var(--ease-out),box-shadow var(--dur-short) var(--ease-out)}.code-box:hover{border-color:var(--color-ink-2)}.code-box:focus{border-color:var(--color-ink);box-shadow:0 0 0 3px var(--focus-ring)}.code-box.filled{border-color:var(--color-ink-2)}.code-boxes.is-complete .code-box{border-color:var(--color-ink);box-shadow:0 0 0 3px var(--focus-ring)}.code-empty-tip{text-align:center;font-size:17px;font-weight:600;letter-spacing:.2px;color:var(--color-ink);margin:2px 0 20px}.pickup-form--stack{flex-direction:column;align-items:center;gap:18px}.pickup-form--stack .code-boxes{flex:0 1 auto;width:100%;justify-content:center}.tip{position:relative;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-left:3px;border:1px solid var(--color-rule-strong);border-radius:50%;font-size:10px;font-weight:600;line-height:1;color:var(--color-ink-2);cursor:help;vertical-align:middle;transition:color var(--dur-short) var(--ease-out),background var(--dur-short) var(--ease-out),border-color var(--dur-short) var(--ease-out)}.tip:hover,.tip:focus,.tip:focus-visible{color:var(--color-ink);border-color:var(--color-ink);background:var(--color-paper-3);outline:none}.tip-bubble{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translate(-50%) translateY(3px);background:var(--color-ink);color:var(--color-paper);font-size:12px;font-weight:400;line-height:1.4;letter-spacing:0;padding:6px 10px;border-radius:8px;width:max-content;max-width:min(210px,72vw);white-space:normal;text-align:center;opacity:0;visibility:hidden;pointer-events:none;transition:opacity var(--dur-short) var(--ease-out),transform var(--dur-short) var(--ease-out),visibility var(--dur-short);z-index:20;box-shadow:0 4px 16px #0003}.tip-bubble:after{content:"";position:absolute;top:100%;left:50%;transform:translate(-50%);border:5px solid transparent;border-top-color:var(--color-ink)}.tip:hover .tip-bubble,.tip:focus .tip-bubble,.tip:focus-visible .tip-bubble{opacity:1;visibility:visible;transform:translate(-50%) translateY(0)}@media(min-width:640px){:root{--radius-card: 2.5rem}}@media(max-width:560px){.card{backdrop-filter:blur(12px) saturate(1.15);-webkit-backdrop-filter:blur(12px) saturate(1.15)}.header{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:start;margin-bottom:20px}.header>div:first-child{display:contents}.header h1{grid-column:1;grid-row:1;font-size:20px}.header-actions{grid-column:2;grid-row:1}.header p{grid-column:1 / -1;grid-row:2;font-size:12px;margin-top:0}.header-actions a{font-size:12.5px;padding:10px}.tab{padding:12px 0}.btn-danger{padding:10px 12px}.filter-bar{grid-template-columns:minmax(0,1fr)}.filter-actions{flex-direction:column;align-items:stretch}.filter-actions .btn{width:100%}.filter-actions .cleanup-btn{margin-left:0}.file-list-item{flex-wrap:wrap;row-gap:8px}.file-list-item .fname{flex:1 1 100px}.row-del{order:3;margin-left:auto}.fmetas{order:4;flex:1 1 100%;grid-template-columns:52px 78px 44px 1fr;gap:0 6px}}@media(max-width:479px){.pickup-form{flex-wrap:wrap}.pickup-form .btn-auto{width:100%;justify-content:center}}@media(max-width:420px){.container{padding:24px 12px 48px}.card{padding:24px 18px}.field-row{flex-direction:column;gap:0}.stepper{display:none}.expire-control .expire-unit{flex-basis:5.5rem;width:5.5rem}.expire-control .expire-value{padding-right:12px}.dz{padding:22px 14px}.pickup-form{flex-wrap:wrap}.code-boxes{gap:8px;width:100%;justify-content:space-between}.code-box{flex:0 1 auto;width:56px;min-width:0;height:54px;font-size:21px}#fileCodeBoxes,#textCodeBoxes{justify-content:center}.pickup-form .btn-auto{width:100%;justify-content:center}.tip-bubble{max-width:78vw}}@media(max-width:719px){body.bg-ready{background-attachment:scroll}.share-grid{flex-direction:column;gap:20px}.command-box{flex-grow:0}.code-value{font-size:34px;letter-spacing:5px}.share-right{padding:20px 12px}}@media(prefers-reduced-motion:reduce){body{transition:none}.card{animation:none}.btn,.header-actions a,.input,.file-list-item,.btn-danger,.btn-copy-cmd,.code-card,.code-box,.extra > summary,.extra > summary::after,.tip,.tip-bubble,.dz,.file-chip,transition: none}} .thumb{display:block;max-width:100%;max-height:320px;margin:0 auto 12px;border-radius:12px;border:1px solid var(--color-rule)}.batch-link{display:block;padding:8px 12px;margin-top:6px;border-radius:8px;background:var(--color-paper-3);color:var(--color-ink);text-decoration:none;font-size:13px;font-family:var(--font-mono)}.batch-link:hover{background:var(--color-accent-soft)}.form-success{color:var(--color-accent);text-align:center;margin-bottom:14px;font-size:14px}.check-line{display:flex;align-items:center;gap:8px;font-weight:400}';var ka="Cloudflare FileBox\uFF1A\u4E0A\u4F20\u6587\u4EF6\u6216\u6587\u672C\uFF0C\u751F\u6210 5 \u4F4D\u53D6\u4EF6\u7801\uFF0C\u51ED\u53D6\u4EF6\u7801\u4E0B\u8F7D\u3002";function G(e,t,r=!1,n="",o=ka,a=""){return`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#f5f5f7" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#101012" media="(prefers-color-scheme: dark)">
  <title>${A(e)}</title>
  <meta name="description" content="${A(o)}">
  <link rel="icon" href="https://q1.qlogo.cn/g?b=qq&nk=2847495839&s=100">
  <script type="speculationrules">
  {"prefetch":[{"source":"document","where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":"/api/*"}},{"not":{"href_matches":"/admin/logout*"}},{"not":{"href_matches":"/admin/delete/*"}},{"not":{"href_matches":"/admin/cleanup*"}},{"not":{"href_matches":"/r/*"}}]},"eagerness":"moderate"}]}
  </script>
  <style>${Tn}</style>
  ${a}
  ${n?`<style>body.bg-ready{background-image:url("${n}")}</style>`:""}
</head>
<body>
  <div class="container${r?" container-wide":""}">
    <main>${t}</main>
    <footer class="footer">
        <a href="/">Cloudflare FileBox</a> \xB7 \u6587\u4EF6\u4E0E\u6587\u672C\u4E34\u65F6\u5206\u4EAB
        <a href="https://github.com/jeio258/cloudflare-FileBox" target="_blank" rel="noopener" class="github-link">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
          GitHub
        </a>
      </footer>
  </div>
  <script>
  (function () {
    function paint() { document.body.classList.add('bg-ready'); }
    if ('requestIdleCallback' in window) requestIdleCallback(paint, { timeout: 2000 });
    else setTimeout(paint, 600);
  })();
  (function () {
    if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) return;
    var seen = {};
    document.addEventListener('mouseover', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      if (a.origin !== location.origin) return;
      var href = a.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || href.indexOf('/api/') === 0 || href.indexOf('/r/') === 0 || /logout|delete|cleanup/.test(href)) return;
      if (seen[href]) return;
      seen[href] = 1;
      var l = document.createElement('link');
      l.rel = 'prefetch';
      l.as = 'document';
      l.href = href;
      document.head.appendChild(l);
    }, { passive: true });
  })();
  function codeCopy(el, t) {
    navigator.clipboard.writeText(t).then(function () {
      var hint = el.querySelector('.click-hint');
      var target = hint || el.querySelector('span') || el;
      var prev = hint ? '\u70B9\u51FB\u590D\u5236' : target.textContent;
      target.textContent = '\u5DF2\u590D\u5236';
      setTimeout(function () { target.textContent = prev; }, 1500);
    });
  }
  </script>
</body>
</html>`}var Cl=`
    var CFG = window.__fcb || {};
    var MAX_TEXT_BYTES = CFG.maxTextBytes || ${524288};
    var SEND_LABEL = '\u53D1\u4EF6\u5E76\u83B7\u53D6\u53D6\u4EF6\u7801';
    var pendingFiles = [];
    var thumbJobs = {};

    function fmtBytes(n) {
      if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
      if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
      if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
      return n + ' B';
    }

    function switchTab(name) {
      document.querySelectorAll('.tab').forEach(function (t) {
        t.classList.toggle('active', t.getAttribute('data-tab') === name);
      });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      var panel = document.getElementById('tab-' + name);
      if (panel) panel.classList.add('active');
    }

    function maxBytes() {
      var dz = document.getElementById('dropZone');
      var n = dz ? parseInt(dz.getAttribute('data-max-bytes'), 10) : 0;
      return Number.isFinite(n) && n > 0 ? n : Infinity;
    }

    function notice(msg) {
      var el = document.getElementById('uploadNotice');
      if (!el) return;
      el.textContent = msg || '';
      el.hidden = !msg;
    }

    function overLimit() {
      return pendingFiles.some(function (f) { return f.size > maxBytes(); });
    }

    function reportOverLimit() {
      if (!overLimit()) { notice(''); return false; }
      notice('\u6587\u4EF6\u8D85\u8FC7 ' + fmtBytes(maxBytes()) + ' \u4E0A\u9650\uFF0C\u70B9\u51FB\u53D1\u4EF6\u4E0D\u4F1A\u5F00\u59CB\u4E0A\u4F20');
      return true;
    }

    function setFiles(list) {
      pendingFiles = Array.prototype.slice.call(list || []);
      pendingFiles.forEach(prepareThumb);
      renderChips();
      reportOverLimit();
    }

    function renderChips() {
      var box = document.getElementById('fileList');
      if (!box) return;
      box.textContent = '';
      pendingFiles.forEach(function (file, idx) {
        var over = file.size > maxBytes();
        var chip = document.createElement('div');
        chip.className = over ? 'file-chip chip-over' : 'file-chip';
        var name = document.createElement('span');
        name.className = 'chip-name';
        name.textContent = file.name;
        var size = document.createElement('span');
        size.className = 'chip-size';
        size.textContent = over ? fmtBytes(file.size) + ' \xB7 \u8D85\u4E0A\u9650' : fmtBytes(file.size);
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'chip-remove';
        rm.setAttribute('aria-label', '\u79FB\u9664 ' + file.name);
        rm.textContent = '\xD7';
        rm.onclick = function () {
          pendingFiles.splice(idx, 1);
          renderChips();
          reportOverLimit();
        };
        chip.appendChild(name);
        chip.appendChild(size);
        chip.appendChild(rm);
        box.appendChild(chip);
      });
    }

    function initDropZone() {
      var dz = document.getElementById('dropZone');
      var input = document.getElementById('fileInput');
      if (!dz || !input) return;
      dz.addEventListener('click', function (e) { if (e.target !== input) input.click(); });
      dz.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
      });
      ['dragenter', 'dragover'].forEach(function (ev) {
        dz.addEventListener(ev, function (e) { e.preventDefault(); dz.setAttribute('data-dragging', 'true'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        dz.addEventListener(ev, function (e) { e.preventDefault(); dz.removeAttribute('data-dragging'); });
      });
      dz.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files.length) setFiles(e.dataTransfer.files);
      });
      input.addEventListener('change', function () {
        if (input.files.length) setFiles(input.files);
        input.value = '';
      });
      ['dragover', 'drop'].forEach(function (ev) {
        window.addEventListener(ev, function (e) { e.preventDefault(); });
      });
      window.addEventListener('paste', function (e) {
        var target = e.target;
        if (target && target.closest && target.closest('input, textarea, [contenteditable]')) return;
        var files = e.clipboardData && e.clipboardData.files;
        if (files && files.length) { e.preventDefault(); setFiles(files); }
      });
    }

    function bindExpire(valueId, styleId, maxId) {
      var value = document.getElementById(valueId);
      var style = document.getElementById(styleId);
      var max = maxId ? document.getElementById(maxId) : null;
      if (!style || !value) return;
      var control = style.closest('.expire-control');
      function sync() {
        var m = style.value;
        if (control) control.setAttribute('data-style', m);
        value.disabled = (m === 'forever');
        value.required = (m !== 'forever');
        if (max) {
          if (m === 'count') { max.value = value.value; max.disabled = true; }
          else { max.disabled = false; if (max.value === '') max.value = '-1'; }
        }
      }
      style.addEventListener('change', sync);
      value.addEventListener('input', function () {
        if (max && style.value === 'count') max.value = value.value;
      });
      if (control) {
        control.querySelectorAll('.stepper button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var step = parseInt(btn.getAttribute('data-step'), 10);
            var n = parseInt(value.value, 10);
            if (!Number.isFinite(n)) n = 1;
            value.value = String(Math.max(1, n + step));
            value.dispatchEvent(new Event('input', { bubbles: true }));
          });
        });
      }
      sync();
    }

    function uploadParams() {
      var style = document.getElementById('fileExpireStyle');
      var value = document.getElementById('fileExpireValue');
      var max = document.getElementById('fileMaxDownloads');
      return {
        expire_style: style ? style.value : 'day',
        expire_value: value && value.value ? value.value : '7',
        max_downloads: max && max.value ? max.value : '-1'
      };
    }

    function turnstileToken() {
      return window.turnstile && window.turnstile.getResponse ? window.turnstile.getResponse() : '';
    }

    function jsonFetch(url, init, timeoutMs) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 30000);
      init = Object.assign({}, init || {}, { signal: ctrl.signal });
      return fetch(url, init).then(function (res) {
        return res.text().then(function (text) {
          clearTimeout(timer);
          var data = null;
          try { data = JSON.parse(text); } catch (e) {}
          if (res.ok && data) return data;
          var err = new Error((data && (data.error || data.msg)) || ('\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ' + res.status + '\uFF09'));
          err.status = res.status;
          throw err;
        });
      }, function (err) {
        clearTimeout(timer);
        var e = new Error('\u7F51\u7EDC\u9519\u8BEF');
        e.network = true;
        throw e;
      });
    }

    function netProfile() {
      var c = navigator.connection || {};
      var narrow = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
      var mobile = narrow || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '');
      var slow = c.saveData || /(^|-)2g$|^3g$/.test(c.effectiveType || '');
      return { mobile: mobile, slow: slow, start: slow ? 1 : mobile ? 2 : 3, max: 4 };
    }

    function xhrRequest(method, url, body, headers) {
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        var done = false;
        var stallTimer = null;
        function finish() {
          if (done) return false;
          done = true;
          if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
          return true;
        }
        function touch() {
          if (done) return;
          if (stallTimer) clearTimeout(stallTimer);
          stallTimer = setTimeout(function () {
            if (!finish()) return;
            try { xhr.abort(); } catch (e) {}
            var err = new Error('\u4E0A\u4F20\u505C\u6EDE\uFF0C\u6B63\u5728\u91CD\u8BD5');
            err.network = true;
            reject(err);
          }, 30000);
        }
        xhr.open(method, url, true);
        xhr.timeout = 300000;
        Object.keys(headers || {}).forEach(function (k) {
          if (headers[k]) xhr.setRequestHeader(k, headers[k]);
        });
        if (xhr.upload) xhr.upload.onprogress = touch;
        xhr.onprogress = touch;
        xhr.onload = function () {
          if (!finish()) return;
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve({ text: xhr.responseText, etag: xhr.getResponseHeader('ETag') || '' });
            return;
          }
          var msg = '\u4E0A\u4F20\u5931\u8D25\uFF08HTTP ' + xhr.status + '\uFF09';
          try {
            var data = JSON.parse(xhr.responseText);
            if (data && (data.error || data.msg)) msg = data.error || data.msg;
          } catch (e) {}
          var err = new Error(msg);
          err.status = xhr.status;
          reject(err);
        };
        xhr.onerror = function () {
          if (!finish()) return;
          var err = new Error('\u4E0A\u4F20\u7F51\u7EDC\u9519\u8BEF');
          err.network = true;
          reject(err);
        };
        xhr.ontimeout = function () {
          if (!finish()) return;
          var err = new Error('\u4E0A\u4F20\u8D85\u65F6');
          err.network = true;
          reject(err);
        };
        xhr.onabort = function () {
          if (!finish()) return;
          var err = new Error('\u4E0A\u4F20\u5DF2\u4E2D\u65AD');
          err.network = true;
          reject(err);
        };
        touch();
        xhr.send(body);
      });
    }

    function withRetry(fn, attempts) {
      var max = attempts || 3;
      function run(n) {
        return fn().catch(function (err) {
          var retryable = err && (err.network || !err.status || err.status >= 500 || err.status === 408 || err.status === 429);
          if (!retryable || n + 1 >= max) throw err;
          return new Promise(function (resolve) { setTimeout(resolve, 400 * (n + 1)); }).then(function () {
            return run(n + 1);
          });
        });
      }
      return run(0);
    }

    function runPool(items, sizeOf, worker, lanes) {
      var index = 0;
      var active = 0;
      var limit = lanes.start || 3;
      var max = lanes.max || 4;
      var results = new Array(items.length);
      var settled = false;
      return new Promise(function (resolve, reject) {
        function pump() {
          if (settled) return;
          while (active < limit && index < items.length) {
            (function (i) {
              active += 1;
              var started = Date.now();
              Promise.resolve(worker(items[i], i)).then(function (value) {
                active -= 1;
                results[i] = value;
                var ms = Date.now() - started;
                var bytes = sizeOf(items[i]);
                if (ms > 0 && bytes > 0) {
                  var bps = bytes / (ms / 1000);
                  if (bps >= 1.2 * 1048576 && limit < max) limit += 1;
                  else if (bps < 120 * 1024 && limit > 1) limit -= 1;
                }
                pump();
              }, function (err) {
                settled = true;
                reject(err);
              });
            })(index++);
          }
          if (index >= items.length && active === 0) {
            settled = true;
            resolve(results);
          }
        }
        pump();
      });
    }

    function thumbJobKey(file) {
      return file.name + '|' + file.size + '|' + (file.lastModified || 0);
    }

    function prepareThumb(file) {
      var key = thumbJobKey(file);
      if (thumbJobs[key]) return thumbJobs[key];
      if (!/^image\\//.test(file.type || '')) {
        thumbJobs[key] = Promise.resolve(null);
        return thumbJobs[key];
      }
      thumbJobs[key] = new Promise(function (resolve) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          var maxEdge = 720;
          var scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          if (!ctx) { URL.revokeObjectURL(url); resolve(null); return; }
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          canvas.toBlob(function (blob) {
            resolve(blob && blob.size <= 131072 ? blob : null);
          }, 'image/webp', 0.72);
        };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
      return thumbJobs[key];
    }

    function uploadThumb(file, code) {
      var job = thumbJobs[thumbJobKey(file)];
      if (!job) return Promise.resolve();
      var request = job.then(function (blob) {
        if (!blob) return;
        return fetch('/api/thumb/' + encodeURIComponent(code), { method: 'POST', body: blob }).catch(function () {});
      }).catch(function () {});
      return Promise.race([
        request,
        new Promise(function (resolve) { setTimeout(resolve, 5000); })
      ]).catch(function () {});
    }

    function uploadFile(file, params, customCode) {
      var token = turnstileToken();
      var profile = netProfile();
      var attempts = profile.slow ? 4 : 3;
      var lanes = { start: profile.start, max: profile.max };
      return jsonFetch('/api/uploads/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          mime: file.type || 'application/octet-stream',
          expire_style: params.expire_style,
          expire_value: params.expire_value,
          max_downloads: params.max_downloads,
          code: customCode || '',
          turnstile: token
        })
      }).then(function (plan) {
        var uploadId = plan.uploadId;
        var completeBody = {};
        var chain;
        if (plan.mode === 'single') {
          chain = withRetry(function () {
            return xhrRequest('PUT', plan.uploadUrl, file, {});
          }, attempts);
        } else if (plan.parts && plan.parts.length) {
          var parts = plan.parts || [];
          var partSize = plan.partSize;
          chain = runPool(parts, function (part) {
            var start = (part.partNumber - 1) * partSize;
            return Math.min(file.size, start + partSize) - start;
          }, function (part) {
            var start = (part.partNumber - 1) * partSize;
            var blob = file.slice(start, Math.min(file.size, start + partSize));
            return withRetry(function () {
              return xhrRequest('PUT', part.url, blob, {});
            }, attempts).then(function (res) {
              var etag = (res.etag || '').replace(/^"|"$/g, '');
              if (!etag) throw new Error('\u5206\u7247\u7F3A\u5C11 ETag');
              return { partNumber: part.partNumber, etag: etag };
            });
          }, lanes).then(function (done) {
            completeBody = { parts: done };
          });
        } else {
          var indices = [];
          for (var i = 0; i < plan.totalParts; i++) indices.push(i);
          chain = runPool(indices, function (idx) {
            var start = idx * plan.partSize;
            return Math.min(file.size, start + plan.partSize) - start;
          }, function (idx) {
            var start = idx * plan.partSize;
            var blob = file.slice(start, Math.min(file.size, start + plan.partSize));
            return withRetry(function () {
              return xhrRequest('PUT', '/api/uploads/' + encodeURIComponent(uploadId) + '/parts/' + idx, blob, {
                'Content-Type': 'application/octet-stream'
              });
            }, attempts).then(function (res) {
              var data = null;
              try { data = JSON.parse(res.text); } catch (e) {}
              var etag = data && data.etag ? String(data.etag).replace(/^"|"$/g, '') : '';
              if (!etag) throw new Error('\u5206\u7247\u7F3A\u5C11 ETag');
              return { partNumber: idx + 1, etag: etag };
            });
          }, lanes).then(function (done) {
            completeBody = { parts: done };
          });
        }
        return chain.then(function () {
          return jsonFetch('/api/uploads/' + encodeURIComponent(uploadId) + '/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(completeBody)
          }, 60000);
        }, function (err) {
          fetch('/api/uploads/' + encodeURIComponent(uploadId) + '/abort', { method: 'POST' }).catch(function () {});
          throw err;
        }).then(function (result) {
          return uploadThumb(file, result.code).then(function () { return result; });
        });
      });
    }

    function handleUpload(e) {
      e.preventDefault();
      if (!pendingFiles.length) { notice('\u8BF7\u5148\u9009\u62E9\u6587\u4EF6'); return false; }
      if (reportOverLimit()) return false;
      notice('');
      var btn = document.getElementById('submitBtn');
      var hiddenCode = document.getElementById('fileCode');
      var custom = hiddenCode ? hiddenCode.value.trim() : '';
      var files = pendingFiles.slice();
      var params = uploadParams();
      btn.disabled = true;
      btn.textContent = '\u4E0A\u4F20\u4E2D\u2026';
      var results = [];
      var chain = Promise.resolve();
      files.forEach(function (file, idx) {
        chain = chain.then(function () {
          if (files.length > 1) btn.textContent = '\u4E0A\u4F20\u4E2D ' + (idx + 1) + '/' + files.length + '\u2026';
          return uploadFile(file, params, files.length === 1 ? custom : '').then(function (res) {
            results.push(res);
          });
        });
      });
      chain.then(function () {
        if (results.length === 1) {
          btn.textContent = '\u4E0A\u4F20\u5B8C\u6210\uFF0C\u8DF3\u8F6C\u4E2D\u2026';
          window.location.href = '/r/' + results[0].code;
          return;
        }
        btn.disabled = false;
        btn.textContent = SEND_LABEL;
        var box = document.getElementById('fileList');
        box.textContent = '';
        results.forEach(function (r) {
          var a = document.createElement('a');
          a.className = 'batch-link';
          a.href = '/r/' + r.code;
          a.textContent = r.code + ' \xB7 ' + r.filename;
          box.appendChild(a);
        });
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = SEND_LABEL;
        notice((err && err.message) || '\u4E0A\u4F20\u5931\u8D25');
      });
      return false;
    }

    function updateTextBytes(el) {
      var out = document.getElementById('textBytes');
      if (out) out.textContent = fmtBytes(new TextEncoder().encode(el.value).length);
    }

    function prepareTextSubmit(e) {
      var token = document.getElementById('textTurnstileToken');
      if (token) token.value = turnstileToken();
      var input = document.getElementById('textInput');
      var bytes = input ? new TextEncoder().encode(input.value).length : 0;
      if (bytes > MAX_TEXT_BYTES) {
        e.preventDefault();
        alert('\u6587\u672C\u8FC7\u957F\uFF0C\u6700\u5927\u652F\u6301 ' + (MAX_TEXT_BYTES / 1024) + 'KB\uFF08\u5F53\u524D ' + fmtBytes(bytes) + '\uFF09');
        return false;
      }
      var b = document.getElementById('textSubmitBtn');
      if (b) { b.disabled = true; b.textContent = '\u4FDD\u5B58\u4E2D\u2026'; }
      return true;
    }

    window.addEventListener('pageshow', function () {
      var tb = document.getElementById('textSubmitBtn');
      if (tb) { tb.disabled = false; tb.textContent = SEND_LABEL; }
      var ub = document.getElementById('submitBtn');
      if (ub) { ub.disabled = false; ub.textContent = SEND_LABEL; }
    });

    document.addEventListener('DOMContentLoaded', function () {
      initDropZone();
      bindExpire('fileExpireValue', 'fileExpireStyle', 'fileMaxDownloads');
      bindExpire('textExpireValue', 'textExpireStyle', 'textMaxDownloads');
      if (/[?&]send=1/.test(location.search)) {
        var dz = document.getElementById('dropZone');
        if (dz) { dz.scrollIntoView({ block: 'center' }); dz.focus(); }
      }
    });
`,Rn=`
    function codeGroupBoxes(group) {
      return Array.prototype.slice.call(group.querySelectorAll('.code-box'));
    }

    function syncCodeGroup(group) {
      var boxes = codeGroupBoxes(group);
      var hidden = document.getElementById(group.getAttribute('data-code-target'));
      if (!hidden) return;
      hidden.value = boxes.map(function (b) { return b.value; }).join('');
      boxes.forEach(function (b) { b.classList.toggle('filled', !!b.value); });
      autoSubmitPickup(group, hidden.value);
    }

    function fillCodeBoxes(group, digits, start) {
      var boxes = codeGroupBoxes(group);
      var text = String(digits || '').replace(/\\D/g, '').slice(0, boxes.length);
      if (!text) return;
      var from = text.length >= boxes.length ? 0 : Math.max(0, start || 0);
      if (from + text.length > boxes.length) from = Math.max(0, boxes.length - text.length);
      for (var j = 0; j < text.length; j++) boxes[from + j].value = text[j];
      var focusIndex = Math.min(from + text.length, boxes.length - 1);
      if (boxes[focusIndex]) boxes[focusIndex].focus();
      syncCodeGroup(group);
    }

    function autoSubmitPickup(group, value) {
      if (!group.hasAttribute('data-autosubmit') || !/^\\d{5}$/.test(value)) return;
      var form = group.closest('form');
      if (!form || form.dataset.submitting === '1') return;
      form.dataset.submitting = '1';
      group.classList.add('is-complete');
      setTimeout(function () {
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.submit();
      }, 220);
    }

    function initCodeGroups() {
      document.querySelectorAll('.code-boxes[data-code-target]').forEach(function (group) {
        if (group.getAttribute('data-code-ready') === '1') return;
        group.setAttribute('data-code-ready', '1');
        var boxes = codeGroupBoxes(group);
        boxes.forEach(function (b, i) {
          b.addEventListener('input', function () {
            var digits = (b.value || '').replace(/\\D/g, '');
            if (digits.length > 1) {
              b.value = '';
              fillCodeBoxes(group, digits, i);
              return;
            }
            b.value = digits.slice(-1);
            if (b.value && i < boxes.length - 1) boxes[i + 1].focus();
            syncCodeGroup(group);
          });
          b.addEventListener('keydown', function (e) {
            if (/^[0-9]$/.test(e.key) && b.value) {
              e.preventDefault();
              b.value = e.key;
              if (i < boxes.length - 1) boxes[i + 1].focus();
              syncCodeGroup(group);
              return;
            }
            if (e.key === 'Backspace' && !b.value && i > 0) {
              e.preventDefault();
              boxes[i - 1].value = '';
              boxes[i - 1].focus();
              syncCodeGroup(group);
            } else if (e.key === 'ArrowLeft' && i > 0) boxes[i - 1].focus();
            else if (e.key === 'ArrowRight' && i < boxes.length - 1) boxes[i + 1].focus();
          });
          b.addEventListener('paste', function (e) {
            var raw = (e.clipboardData || window.clipboardData).getData('text') || '';
            var text = raw.replace(/\\D/g, '').slice(0, boxes.length);
            if (!text) return;
            e.preventDefault();
            fillCodeBoxes(group, text, i);
          });
        });
      });
    }

    function submitPickup(e) {
      var hidden = document.getElementById('pickupCode');
      if (!hidden || !/^\\d{5}$/.test(hidden.value)) {
        e.preventDefault();
        var boxes = document.querySelectorAll('#pickupBoxes .code-box');
        for (var i = 0; i < boxes.length; i++) {
          if (!boxes[i].value) { boxes[i].focus(); break; }
        }
        return false;
      }
      return true;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCodeGroups);
    else initCodeGroups();
`;var Je='var CFG=window.__fcb||{},MAX_TEXT_BYTES=CFG.maxTextBytes||524288,SEND_LABEL="\\u53D1\\u4EF6\\u5E76\\u83B7\\u53D6\\u53D6\\u4EF6\\u7801",pendingFiles=[],thumbJobs={};function fmtBytes(e){return e>=1073741824?(e/1073741824).toFixed(1)+" GB":e>=1048576?(e/1048576).toFixed(1)+" MB":e>=1024?(e/1024).toFixed(1)+" KB":e+" B"}function switchTab(e){document.querySelectorAll(".tab").forEach(function(n){n.classList.toggle("active",n.getAttribute("data-tab")===e)}),document.querySelectorAll(".tab-panel").forEach(function(n){n.classList.remove("active")});var t=document.getElementById("tab-"+e);t&&t.classList.add("active")}function maxBytes(){var e=document.getElementById("dropZone"),t=e?parseInt(e.getAttribute("data-max-bytes"),10):0;return Number.isFinite(t)&&t>0?t:1/0}function notice(e){var t=document.getElementById("uploadNotice");t&&(t.textContent=e||"",t.hidden=!e)}function overLimit(){return pendingFiles.some(function(e){return e.size>maxBytes()})}function reportOverLimit(){return overLimit()?(notice("\\u6587\\u4EF6\\u8D85\\u8FC7 "+fmtBytes(maxBytes())+" \\u4E0A\\u9650\\uFF0C\\u70B9\\u51FB\\u53D1\\u4EF6\\u4E0D\\u4F1A\\u5F00\\u59CB\\u4E0A\\u4F20"),!0):(notice(""),!1)}function setFiles(e){pendingFiles=Array.prototype.slice.call(e||[]),pendingFiles.forEach(prepareThumb),renderChips(),reportOverLimit()}function renderChips(){var e=document.getElementById("fileList");e&&(e.textContent="",pendingFiles.forEach(function(t,n){var a=t.size>maxBytes(),r=document.createElement("div");r.className=a?"file-chip chip-over":"file-chip";var i=document.createElement("span");i.className="chip-name",i.textContent=t.name;var o=document.createElement("span");o.className="chip-size",o.textContent=a?fmtBytes(t.size)+" \\xB7 \\u8D85\\u4E0A\\u9650":fmtBytes(t.size);var u=document.createElement("button");u.type="button",u.className="chip-remove",u.setAttribute("aria-label","\\u79FB\\u9664 "+t.name),u.textContent="\\xD7",u.onclick=function(){pendingFiles.splice(n,1),renderChips(),reportOverLimit()},r.appendChild(i),r.appendChild(o),r.appendChild(u),e.appendChild(r)}))}function initDropZone(){var e=document.getElementById("dropZone"),t=document.getElementById("fileInput");!e||!t||(e.addEventListener("click",function(n){n.target!==t&&t.click()}),e.addEventListener("keydown",function(n){(n.key==="Enter"||n.key===" ")&&(n.preventDefault(),t.click())}),["dragenter","dragover"].forEach(function(n){e.addEventListener(n,function(a){a.preventDefault(),e.setAttribute("data-dragging","true")})}),["dragleave","drop"].forEach(function(n){e.addEventListener(n,function(a){a.preventDefault(),e.removeAttribute("data-dragging")})}),e.addEventListener("drop",function(n){n.dataTransfer&&n.dataTransfer.files.length&&setFiles(n.dataTransfer.files)}),t.addEventListener("change",function(){t.files.length&&setFiles(t.files),t.value=""}),["dragover","drop"].forEach(function(n){window.addEventListener(n,function(a){a.preventDefault()})}),window.addEventListener("paste",function(n){var a=n.target;if(!(a&&a.closest&&a.closest("input, textarea, [contenteditable]"))){var r=n.clipboardData&&n.clipboardData.files;r&&r.length&&(n.preventDefault(),setFiles(r))}}))}function bindExpire(e,t,n){var a=document.getElementById(e),r=document.getElementById(t),i=n?document.getElementById(n):null;if(!r||!a)return;var o=r.closest(".expire-control");function u(){var c=r.value;o&&o.setAttribute("data-style",c),a.disabled=c==="forever",a.required=c!=="forever",i&&(c==="count"?(i.value=a.value,i.disabled=!0):(i.disabled=!1,i.value===""&&(i.value="-1")))}r.addEventListener("change",u),a.addEventListener("input",function(){i&&r.value==="count"&&(i.value=a.value)}),o&&o.querySelectorAll(".stepper button").forEach(function(c){c.addEventListener("click",function(){var s=parseInt(c.getAttribute("data-step"),10),d=parseInt(a.value,10);Number.isFinite(d)||(d=1),a.value=String(Math.max(1,d+s)),a.dispatchEvent(new Event("input",{bubbles:!0}))})}),u()}function uploadParams(){var e=document.getElementById("fileExpireStyle"),t=document.getElementById("fileExpireValue"),n=document.getElementById("fileMaxDownloads");return{expire_style:e?e.value:"day",expire_value:t&&t.value?t.value:"7",max_downloads:n&&n.value?n.value:"-1"}}function turnstileToken(){return window.turnstile&&window.turnstile.getResponse?window.turnstile.getResponse():""}function jsonFetch(e,t,n){var a=new AbortController,r=setTimeout(function(){a.abort()},n||3e4);return t=Object.assign({},t||{},{signal:a.signal}),fetch(e,t).then(function(i){return i.text().then(function(o){clearTimeout(r);var u=null;try{u=JSON.parse(o)}catch{}if(i.ok&&u)return u;var c=new Error(u&&(u.error||u.msg)||"\\u8BF7\\u6C42\\u5931\\u8D25\\uFF08HTTP "+i.status+"\\uFF09");throw c.status=i.status,c})},function(i){clearTimeout(r);var o=new Error("\\u7F51\\u7EDC\\u9519\\u8BEF");throw o.network=!0,o})}function netProfile(){var e=navigator.connection||{},t=window.matchMedia&&window.matchMedia("(max-width: 640px)").matches,n=t||/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent||""),a=e.saveData||/(^|-)2g$|^3g$/.test(e.effectiveType||"");return{mobile:n,slow:a,start:a?1:n?2:3,max:4}}function xhrRequest(e,t,n,a){return new Promise(function(r,i){var o=new XMLHttpRequest,u=!1,c=null;function s(){return u?!1:(u=!0,c&&(clearTimeout(c),c=null),!0)}function d(){u||(c&&clearTimeout(c),c=setTimeout(function(){if(s()){try{o.abort()}catch{}var l=new Error("\\u4E0A\\u4F20\\u505C\\u6EDE\\uFF0C\\u6B63\\u5728\\u91CD\\u8BD5");l.network=!0,i(l)}},3e4))}o.open(e,t,!0),o.timeout=3e5,Object.keys(a||{}).forEach(function(l){a[l]&&o.setRequestHeader(l,a[l])}),o.upload&&(o.upload.onprogress=d),o.onprogress=d,o.onload=function(){if(s()){if(o.status>=200&&o.status<300){r({text:o.responseText,etag:o.getResponseHeader("ETag")||""});return}var l="\\u4E0A\\u4F20\\u5931\\u8D25\\uFF08HTTP "+o.status+"\\uFF09";try{var v=JSON.parse(o.responseText);v&&(v.error||v.msg)&&(l=v.error||v.msg)}catch{}var p=new Error(l);p.status=o.status,i(p)}},o.onerror=function(){if(s()){var l=new Error("\\u4E0A\\u4F20\\u7F51\\u7EDC\\u9519\\u8BEF");l.network=!0,i(l)}},o.ontimeout=function(){if(s()){var l=new Error("\\u4E0A\\u4F20\\u8D85\\u65F6");l.network=!0,i(l)}},o.onabort=function(){if(s()){var l=new Error("\\u4E0A\\u4F20\\u5DF2\\u4E2D\\u65AD");l.network=!0,i(l)}},d(),o.send(n)})}function withRetry(e,t){var n=t||3;function a(r){return e().catch(function(i){var o=i&&(i.network||!i.status||i.status>=500||i.status===408||i.status===429);if(!o||r+1>=n)throw i;return new Promise(function(u){setTimeout(u,400*(r+1))}).then(function(){return a(r+1)})})}return a(0)}function runPool(e,t,n,a){var r=0,i=0,o=a.start||3,u=a.max||4,c=new Array(e.length),s=!1;return new Promise(function(d,l){function v(){if(!s){for(;i<o&&r<e.length;)(function(p){i+=1;var g=Date.now();Promise.resolve(n(e[p],p)).then(function(f){i-=1,c[p]=f;var m=Date.now()-g,E=t(e[p]);if(m>0&&E>0){var b=E/(m/1e3);b>=1.2*1048576&&o<u?o+=1:b<120*1024&&o>1&&(o-=1)}v()},function(f){s=!0,l(f)})})(r++);r>=e.length&&i===0&&(s=!0,d(c))}}v()})}function thumbJobKey(e){return e.name+"|"+e.size+"|"+(e.lastModified||0)}function prepareThumb(e){var t=thumbJobKey(e);return thumbJobs[t]?thumbJobs[t]:/^image\\//.test(e.type||"")?(thumbJobs[t]=new Promise(function(n){var a=URL.createObjectURL(e),r=new Image;r.onload=function(){var i=720,o=Math.min(1,i/Math.max(r.width,r.height)),u=Math.max(1,Math.round(r.width*o)),c=Math.max(1,Math.round(r.height*o)),s=document.createElement("canvas");s.width=u,s.height=c;var d=s.getContext("2d");if(!d){URL.revokeObjectURL(a),n(null);return}d.drawImage(r,0,0,u,c),URL.revokeObjectURL(a),s.toBlob(function(l){n(l&&l.size<=131072?l:null)},"image/webp",.72)},r.onerror=function(){URL.revokeObjectURL(a),n(null)},r.src=a}),thumbJobs[t]):(thumbJobs[t]=Promise.resolve(null),thumbJobs[t])}function uploadThumb(e,t){var n=thumbJobs[thumbJobKey(e)];if(!n)return Promise.resolve();var a=n.then(function(r){if(r)return fetch("/api/thumb/"+encodeURIComponent(t),{method:"POST",body:r}).catch(function(){})}).catch(function(){});return Promise.race([a,new Promise(function(r){setTimeout(r,5e3)})]).catch(function(){})}function uploadFile(e,t,n){var a=turnstileToken(),r=netProfile(),i=r.slow?4:3,o={start:r.start,max:r.max};return jsonFetch("/api/uploads/plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:e.name,size:e.size,mime:e.type||"application/octet-stream",expire_style:t.expire_style,expire_value:t.expire_value,max_downloads:t.max_downloads,code:n||"",turnstile:a})}).then(function(u){var c=u.uploadId,s={},d;if(u.mode==="single")d=withRetry(function(){return xhrRequest("PUT",u.uploadUrl,e,{})},i);else if(u.parts&&u.parts.length){var l=u.parts||[],v=u.partSize;d=runPool(l,function(f){var m=(f.partNumber-1)*v;return Math.min(e.size,m+v)-m},function(f){var m=(f.partNumber-1)*v,E=e.slice(m,Math.min(e.size,m+v));return withRetry(function(){return xhrRequest("PUT",f.url,E,{})},i).then(function(b){var h=(b.etag||"").replace(/^"|"$/g,"");if(!h)throw new Error("\\u5206\\u7247\\u7F3A\\u5C11 ETag");return{partNumber:f.partNumber,etag:h}})},o).then(function(f){s={parts:f}})}else{for(var p=[],g=0;g<u.totalParts;g++)p.push(g);d=runPool(p,function(f){var m=f*u.partSize;return Math.min(e.size,m+u.partSize)-m},function(f){var m=f*u.partSize,E=e.slice(m,Math.min(e.size,m+u.partSize));return withRetry(function(){return xhrRequest("PUT","/api/uploads/"+encodeURIComponent(c)+"/parts/"+f,E,{"Content-Type":"application/octet-stream"})},i).then(function(b){var h=null;try{h=JSON.parse(b.text)}catch{}var x=h&&h.etag?String(h.etag).replace(/^"|"$/g,""):"";if(!x)throw new Error("\\u5206\\u7247\\u7F3A\\u5C11 ETag");return{partNumber:f+1,etag:x}})},o).then(function(f){s={parts:f}})}return d.then(function(){return jsonFetch("/api/uploads/"+encodeURIComponent(c)+"/complete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(s)},6e4)},function(f){throw fetch("/api/uploads/"+encodeURIComponent(c)+"/abort",{method:"POST"}).catch(function(){}),f}).then(function(f){return uploadThumb(e,f.code).then(function(){return f})})})}function handleUpload(e){if(e.preventDefault(),!pendingFiles.length)return notice("\\u8BF7\\u5148\\u9009\\u62E9\\u6587\\u4EF6"),!1;if(reportOverLimit())return!1;notice("");var t=document.getElementById("submitBtn"),n=document.getElementById("fileCode"),a=n?n.value.trim():"",r=pendingFiles.slice(),i=uploadParams();t.disabled=!0,t.textContent="\\u4E0A\\u4F20\\u4E2D\\u2026";var o=[],u=Promise.resolve();return r.forEach(function(c,s){u=u.then(function(){return r.length>1&&(t.textContent="\\u4E0A\\u4F20\\u4E2D "+(s+1)+"/"+r.length+"\\u2026"),uploadFile(c,i,r.length===1?a:"").then(function(d){o.push(d)})})}),u.then(function(){if(o.length===1){t.textContent="\\u4E0A\\u4F20\\u5B8C\\u6210\\uFF0C\\u8DF3\\u8F6C\\u4E2D\\u2026",window.location.href="/r/"+o[0].code;return}t.disabled=!1,t.textContent=SEND_LABEL;var c=document.getElementById("fileList");c.textContent="",o.forEach(function(s){var d=document.createElement("a");d.className="batch-link",d.href="/r/"+s.code,d.textContent=s.code+" \\xB7 "+s.filename,c.appendChild(d)})}).catch(function(c){t.disabled=!1,t.textContent=SEND_LABEL,notice(c&&c.message||"\\u4E0A\\u4F20\\u5931\\u8D25")}),!1}function updateTextBytes(e){var t=document.getElementById("textBytes");t&&(t.textContent=fmtBytes(new TextEncoder().encode(e.value).length))}function prepareTextSubmit(e){var t=document.getElementById("textTurnstileToken");t&&(t.value=turnstileToken());var n=document.getElementById("textInput"),a=n?new TextEncoder().encode(n.value).length:0;if(a>MAX_TEXT_BYTES)return e.preventDefault(),alert("\\u6587\\u672C\\u8FC7\\u957F\\uFF0C\\u6700\\u5927\\u652F\\u6301 "+MAX_TEXT_BYTES/1024+"KB\\uFF08\\u5F53\\u524D "+fmtBytes(a)+"\\uFF09"),!1;var r=document.getElementById("textSubmitBtn");return r&&(r.disabled=!0,r.textContent="\\u4FDD\\u5B58\\u4E2D\\u2026"),!0}window.addEventListener("pageshow",function(){var e=document.getElementById("textSubmitBtn");e&&(e.disabled=!1,e.textContent=SEND_LABEL);var t=document.getElementById("submitBtn");t&&(t.disabled=!1,t.textContent=SEND_LABEL)}),document.addEventListener("DOMContentLoaded",function(){if(initDropZone(),bindExpire("fileExpireValue","fileExpireStyle","fileMaxDownloads"),bindExpire("textExpireValue","textExpireStyle","textMaxDownloads"),/[?&]send=1/.test(location.search)){var e=document.getElementById("dropZone");e&&(e.scrollIntoView({block:"center"}),e.focus())}});';function An(e){let t=2166136261;for(let r=0;r<e.length;r++)t^=e.charCodeAt(r),t=Math.imul(t,16777619);return(t>>>0).toString(36)}var kn=An(Je),W=e=>`<div class="card">${e}</div>`;function Da(e){return e.isText&&e.maxDownloads>=0&&e.downloadCount>=e.maxDownloads?"***":e.filename}function Pa(){return`<a href="/?send=1">\u53D1\u4EF6</a>
        <a href="/">\u53D6\u4EF6</a>
        <a href="/admin">\u7BA1\u7406</a>`}function ge(e,t,r=Pa()){return`<div class="header">
      <div>
        <h1>${A(e)}</h1>${t?`
        <p>${A(t)}</p>`:""}
      </div>
      <div class="header-actions">${r}</div>
    </div>`}function Ve(e){return`<span class="tip" tabindex="0" role="note" aria-label="${A(e)}">?<span class="tip-bubble" role="tooltip">${A(e)}</span></span>`}function Dn(e){let t=e.names?` name="${e.names.value}"`:"",r=e.names?` name="${e.names.style}"`:"";return`
            <div class="expire-control" data-style="day">
              <input type="number" id="${e.valueId}"${t} class="input expire-value" min="1" value="${e.days}" aria-label="\u6709\u6548\u671F\u6570\u503C">
              <select id="${e.styleId}"${r} class="input expire-unit" aria-label="\u6709\u6548\u671F\u5355\u4F4D">
                <option value="day">\u5929</option>
                <option value="hour">\u5C0F\u65F6</option>
                <option value="minute">\u5206\u949F</option>
                <option value="count">\u6B21\u540E\u5931\u6548</option>
                <option value="forever">\u6C38\u4E45</option>
              </select>
              <div class="stepper">
                <button type="button" data-step="1" tabindex="-1" aria-label="\u589E\u52A0">\u25B2</button>
                <button type="button" data-step="-1" tabindex="-1" aria-label="\u51CF\u5C11">\u25BC</button>
              </div>
            </div>`}function Ze(e){let t=e.ariaPrefix||"\u53D6\u4EF6\u7801",r=e.name?` name="${e.name}"`:"",n=Array.from({length:5},(o,a)=>a+1).map(o=>`        <input class="code-box" type="text" maxlength="${5}" inputmode="numeric" pattern="[0-9]" autocomplete="off"${e.autofocus&&o===1?" autofocus":""} aria-label="${t}\u7B2C ${o} \u4F4D">`).join(`
`);return`
      <div class="code-boxes" id="${e.groupId}" data-code-target="${e.hiddenId}"${e.autosubmit?" data-autosubmit":""}>
${n}
      </div>
      <input type="hidden"${r} id="${e.hiddenId}">`}function Bn(){return`<script>${Rn}</script>`}function Un(e){let t=e.defaultExpireDays>0?e.defaultExpireDays:7,r=e.maxFileSize>0?e.maxFileSize:e.chunkThreshold,n=`
    ${ge("Cloudflare FileBox","\u6587\u4EF6\u4E0E\u6587\u672C\u4E34\u65F6\u5206\u4EAB",'<a href="/admin">\u7BA1\u7406</a>')}
    <form action="/r" method="get" class="pickup-form" onsubmit="return submitPickup(event)">
${Ze({groupId:"pickupBoxes",hiddenId:"pickupCode",name:"code",autofocus:!0,autosubmit:!0})}
      <button type="submit" class="btn btn-warm btn-auto">\u53D6\u4EF6</button>
    </form>`,o=`
    <div class="tabs">
      <button class="tab active" data-tab="file" onclick="switchTab('file')">\u6587\u4EF6</button>
      <button class="tab" data-tab="text" onclick="switchTab('text')">\u6587\u672C</button>
    </div>

    <div id="tab-file" class="tab-panel active">
      <form id="uploadForm" onsubmit="return handleUpload(event)">
        <div class="input-group">
          <div class="dz" id="dropZone" tabindex="0" role="button" aria-labelledby="uploadDzTitle uploadDzHint" data-max-bytes="${r}">
            <span class="dz-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17V5"/><path d="m7 10 5-5 5 5"/><path d="M5 19h14"/></svg></span>
            <span class="dz-title" id="uploadDzTitle">\u70B9\u51FB\u9009\u62E9\uFF0C\u6216\u62D6\u62FD\u6587\u4EF6\u5230\u6B64\u5904</span>
            <span class="dz-hint" id="uploadDzHint">\u652F\u6301\u76F4\u63A5\u7C98\u8D34 \xB7 \u5355\u4E2A\u6587\u4EF6\u4E0A\u9650 ${A(ee(r))}</span>
            <label for="fileInput" class="sr-only">\u9009\u62E9\u6587\u4EF6</label>
            <input type="file" name="file" id="fileInput" class="dz-input" multiple>
          </div>
          <div class="file-chips" id="fileList"></div>
          <p class="upload-notice" id="uploadNotice" role="alert" hidden></p>
        </div>
        <details class="extra">
          <summary>\u989D\u5916\u53D1\u4EF6\u8BBE\u7F6E</summary>
          <div class="extra-body">
            <div class="field-row">
              <div class="input-group">
                <label for="fileExpireValue">\u6709\u6548\u671F ${Ve("\u6709\u6548\u671F\u540E\u6587\u4EF6\u5C06\u88AB\u9500\u6BC1")}</label>
${Dn({valueId:"fileExpireValue",styleId:"fileExpireStyle",days:t})}
              </div>
              <div class="input-group">
                <label for="fileMaxDownloads">\u6700\u5927\u4E0B\u8F7D\u6B21\u6570 ${Ve("\u8BBE\u7F6E\u4E3A -1 \u5219\u4E0D\u9650\u5236\u6B21\u6570")}</label>
                <input type="number" id="fileMaxDownloads" name="max_downloads" value="-1" min="-1" class="input" placeholder="\u4E0D\u9650">
              </div>
            </div>
            <div class="input-group">
              <label for="fileCode">\u81EA\u5B9A\u4E49\u53D6\u4EF6\u7801 <span class="hint">\uFF08\u53EF\u9009\uFF0C\u7559\u7A7A\u81EA\u52A8\u751F\u6210\uFF09</span></label>
${Ze({groupId:"fileCodeBoxes",hiddenId:"fileCode",name:"code",ariaPrefix:"\u81EA\u5B9A\u4E49\u53D6\u4EF6\u7801"})}
            </div>
          </div>
        </details>
        ${e.turnstileSiteKey?`<div class="cf-turnstile" data-sitekey="${A(e.turnstileSiteKey)}" data-size="flexible"></div>`:""}
        <button type="submit" id="submitBtn" class="btn btn-primary">\u53D1\u4EF6\u5E76\u83B7\u53D6\u53D6\u4EF6\u7801</button>
      </form>
    </div>

    <div id="tab-text" class="tab-panel">
      <form action="/api/text" method="post" onsubmit="return prepareTextSubmit(event)">
        <input type="hidden" name="cf-turnstile-response" id="textTurnstileToken">
        <div class="input-group">
          <label for="textInput" class="sr-only">\u6587\u672C\u5185\u5BB9</label>
          <textarea name="text" id="textInput" class="input" placeholder="\u7C98\u8D34\u6216\u8F93\u5165\u8981\u5206\u4EAB\u7684\u6587\u672C\u5185\u5BB9\u2026" required oninput="updateTextBytes(this)"></textarea>
          <div class="progress-meta"><span id="textBytes">0 B</span><span>\u4E0A\u9650 ${524288/1024} KB</span></div>
        </div>
        <details class="extra">
          <summary>\u989D\u5916\u53D1\u4EF6\u8BBE\u7F6E</summary>
          <div class="extra-body">
            <div class="field-row">
              <div class="input-group">
                <label for="textExpireValue">\u6709\u6548\u671F ${Ve("\u6709\u6548\u671F\u540E\u5185\u5BB9\u5C06\u88AB\u9500\u6BC1")}</label>
${Dn({valueId:"textExpireValue",styleId:"textExpireStyle",names:{value:"expire_value",style:"expire_style"},days:t})}
              </div>
              <div class="input-group">
                <label for="textMaxDownloads">\u6700\u5927\u67E5\u770B\u6B21\u6570 ${Ve("\u8BBE\u7F6E\u4E3A -1 \u5219\u4E0D\u9650\u5236\u6B21\u6570")}</label>
                <input type="number" id="textMaxDownloads" name="max_downloads" value="-1" min="-1" class="input" placeholder="\u4E0D\u9650">
              </div>
            </div>
            <div class="input-group">
              <label for="textCode">\u81EA\u5B9A\u4E49\u53D6\u4EF6\u7801 <span class="hint">\uFF08\u53EF\u9009\uFF0C\u7559\u7A7A\u81EA\u52A8\u751F\u6210\uFF09</span></label>
${Ze({groupId:"textCodeBoxes",hiddenId:"textCode",name:"code",ariaPrefix:"\u81EA\u5B9A\u4E49\u53D6\u4EF6\u7801"})}
            </div>
          </div>
        </details>
        <button type="submit" id="textSubmitBtn" class="btn btn-primary">\u53D1\u4EF6\u5E76\u83B7\u53D6\u53D6\u4EF6\u7801</button>
      </form>
    </div>

    <script>
    window.__fcb = {
      chunkThreshold: ${e.chunkThreshold},
      chunkSize: ${8388608},
      maxTextBytes: ${524288}
    };
    </script>
    ${Bn()}
    <script src="/static/home.js?v=${kn}" defer></script>
`;return G("Cloudflare FileBox",W(n)+W(o),!1,e.wallpaperUrl??"","Cloudflare FileBox\uFF1A\u4E0A\u4F20\u6587\u4EF6\u6216\u6587\u672C\uFF0C\u751F\u6210 5 \u4F4D\u53D6\u4EF6\u7801\uFF0C\u51ED\u53D6\u4EF6\u7801\u4E0B\u8F7D\u3002",`<link rel="preload" as="script" href="/static/home.js?v=${kn}" fetchpriority="high">`)}function Qe(e,t=""){let r=`
    ${ge("\u53D6\u4EF6","\u8F93\u5165\u53D6\u4EF6\u7801\u4E0B\u8F7D\u6587\u4EF6")}
    ${e?`<div class="code-empty-tip">\u53D6\u4EF6\u7801 ${A(e)} \u4E0D\u5B58\u5728\u6216\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u8F93\u5165</div>`:""}
    <form action="/r" method="get" class="pickup-form pickup-form--stack" onsubmit="return submitPickup(event)">
${Ze({groupId:"pickupBoxes",hiddenId:"pickupCode",name:"code",autofocus:!0,autosubmit:!0})}
      <button type="submit" class="btn btn-primary btn-auto">\u53D6\u4EF6</button>
    </form>
    ${Bn()}`;return G("\u53D6\u4EF6",W(r),!1,t,"\u8F93\u5165 5 \u4F4D\u53D6\u4EF6\u7801\uFF0C\u4E0B\u8F7D\u5206\u4EAB\u7684\u6587\u4EF6\u6216\u67E5\u770B\u6587\u672C\u3002")}function Pn(e){let t=new Date(e.expireAt).getTime(),r=!Number.isFinite(t)||t-Date.now()>3650*864e5?"\u6C38\u4E45\u6709\u6548":`\u8FC7\u671F: ${new Date(t).toLocaleDateString("zh-CN")}`,n=e.maxDownloads<0?`\u5DF2\u4E0B\u8F7D ${e.downloadCount} \u6B21`:`\u5DF2\u4E0B\u8F7D ${e.downloadCount}/${e.maxDownloads} \u6B21`;return`<div class="meta-row">
            <span>${ee(e.size)}</span>
            <span>${n}</span>
            <span>${r}</span>
          </div>`}function Ma(){return`<div class="file-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
            </svg>
          </div>`}function Ia(e,t){return`
    <div class="share-right">
      <div class="code-card" onclick="codeCopy(this,'${A(e)}')">
        <div class="code-label">\u53D6\u4EF6\u7801</div>
        <div class="code-value">${A(e)}</div>
        <div class="click-hint">\u70B9\u51FB\u590D\u5236</div>
      </div>
      <div class="share-divider"></div>
      <img src="/qrcode/${e}" alt="QR Code" class="qr-img" loading="lazy">
      <div class="qr-title">\u626B\u7801\u5FEB\u901F\u5206\u4EAB</div>
      <button class="btn btn-secondary share-link-btn" data-copy="${A(t)}" onclick="codeCopy(this, this.dataset.copy)">\u590D\u5236\u5206\u4EAB\u94FE\u63A5</button>
    </div>`}function Mn(e,t,r){return`<div class="share-grid"><div class="share-left">${e}</div>${Ia(t,r)}</div>`}function xe(e,t,r="",n){let o=`${t}/r/${e.code}`;if(e.isText){let i=n?.error,s=i!==void 0?`<div class="command-text" id="textContent" style="color:var(--color-danger)">${A(i)}</div>`:`<div class="command-text" id="textContent">${A(n?.text??"")}</div>`,l=i!==void 0?"":`<button class="btn-copy-cmd" id="copyAllBtn" onclick="copyAllText(this)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            <span>\u590D\u5236\u5168\u6587</span>
          </button>`,c=`
        ${ge("\u53D6\u4EF6")}
        <div class="share-title">\u6587\u672C</div>
        <div class="command-box">
          ${s}
          ${l}
        </div>
        ${Pn(e)}
        <script>
        function copyAllText(el) {
          var box = document.getElementById('textContent');
          navigator.clipboard.writeText(box ? box.textContent : '').then(function () {
            var s = el.querySelector('span');
            s.textContent = '\u5DF2\u590D\u5236';
            setTimeout(function () { s.textContent = '\u590D\u5236\u5168\u6587'; }, 1500);
          });
        }
        </script>`;return G("\u53D6\u4EF6",W(Mn(c,e.code,o)),!0,r,"\u51ED\u53D6\u4EF6\u7801\u4E0B\u8F7D\u6587\u4EF6\u6216\u67E5\u770B\u6587\u672C\u3002")}let a=`
        ${ge("\u53D6\u4EF6")}
        <div class="share-title">${A(Da(e))}</div>
        <div class="command-box" style="align-items:center;justify-content:center">
          ${e.hasThumb?`<img class="thumb" src="/api/thumb/${e.code}" alt="\u9884\u89C8" loading="lazy">`:Ma()}
          <a id="dlBtn" href="/api/download/${A(e.code)}" class="btn btn-primary btn-auto">\u4E0B\u8F7D\u6587\u4EF6</a>
        </div>
        ${Pn(e)}`;return G("\u53D6\u4EF6",W(Mn(a,e.code,o)),!0,r,"\u51ED\u53D6\u4EF6\u7801\u4E0B\u8F7D\u6587\u4EF6\u6216\u67E5\u770B\u6587\u672C\u3002")}function X(e,t,r=""){let n=`
    <div class="header"><h1>${A(e)}</h1></div>
    <p style="text-align:center">${A(t)}</p>
    <a href="/" class="btn btn-secondary" style="margin-top:16px">\u8FD4\u56DE</a>`;return G(e,W(n),!1,r,"Cloudflare FileBox \u9875\u9762\u63D0\u793A\u3002")}function et(e,t=""){let r=`
    ${ge("\u7BA1\u7406\u5458\u767B\u5F55","Cloudflare FileBox \u7BA1\u7406\u540E\u53F0",'<a href="/">\u9996\u9875</a>')}
    ${e?`<div style="color:var(--color-danger);text-align:center;margin-bottom:16px;font-size:14px">${A(e)}</div>`:""}
    <form action="/admin/login" method="post">
      <div class="input-group"><label for="adminPassword">\u5BC6\u7801</label><input id="adminPassword" type="password" name="password" class="input" placeholder="\u8F93\u5165\u7BA1\u7406\u5458\u5BC6\u7801" required autofocus></div>
      <button type="submit" class="btn btn-primary">\u767B\u5F55</button>
    </form>`;return G("\u7BA1\u7406\u5458\u767B\u5F55",W(r),!1,t,"Cloudflare FileBox \u7BA1\u7406\u5458\u767B\u5F55\u3002")}var In="\u7BA1\u7406\u9762\u677F",Ba={newest:"\u6700\u65B0\u4E0A\u4F20",oldest:"\u6700\u65E9\u4E0A\u4F20",largest:"\u6587\u4EF6\u6700\u5927",smallest:"\u6587\u4EF6\u6700\u5C0F",mostDownloaded:"\u4E0B\u8F7D\u6700\u591A",leastDownloaded:"\u4E0B\u8F7D\u6700\u5C11"};function $n(e,t,r,n,o,a=""){let i=Math.ceil(t/50),s=e.map(f=>`<div class="file-list-item ${new Date(f.expireAt).getTime()<Date.now()?"expired":""}">
        <span class="tag">${f.isText?"\u6587\u672C":"\u6587\u4EF6"}</span>
        <a class="fname" href="/r/${A(f.code)}" title="\u6253\u5F00\u53D6\u4EF6\u9875">${f.isText?"\u6587\u672C":A(f.filename)}</a>
        <span class="fmetas">
          <span class="fmeta">${A(f.code)}</span>
          <span class="fmeta">${ee(f.size)}</span>
          <span class="fmeta">${f.downloadCount}\u6B21</span>
          <span class="fmeta">${f.expireAt.slice(0,10)}</span>
        </span>
        <form method="post" action="/admin/delete/${f.id}" class="row-del" onsubmit="return confirm('\u786E\u8BA4\u5220\u9664\uFF1F')">
          <button type="submit" class="btn-danger">\u5220\u9664</button>
        </form>
      </div>`).join(""),l=f=>{let d=new URLSearchParams({page:String(f)});return n.keyword&&d.set("keyword",n.keyword),n.dateFrom&&d.set("date_from",n.dateFrom),n.dateTo&&d.set("date_to",n.dateTo),n.sort!=="newest"&&d.set("sort",n.sort),`/admin?${d}`},c=Object.entries(Ba).map(([f,d])=>`<option value="${f}"${f===n.sort?" selected":""}>${d}</option>`).join(""),u=n.keyword||n.dateFrom||n.dateTo||n.sort!=="newest",p=`
    ${ge(In,`\u5171 ${t} \u4E2A\u6587\u4EF6${o?o.limit>0?` \xB7 \u5DF2\u7528 ${ee(o.used)} / \u4E0A\u9650 ${ee(o.limit)}`:` \xB7 \u5DF2\u7528 ${ee(o.used)}\uFF08\u4E0D\u9650\u603B\u91CF\uFF09`:""}`,'<a href="/">\u9996\u9875</a><a href="/admin/settings">\u8BBE\u7F6E</a><a href="/admin/logout">\u9000\u51FA</a>')}

    <form method="get" action="/admin" class="admin-filters">
      <details class="extra filter-panel"${u?" open":""}>
        <summary>\u7B5B\u9009\u4E0E\u6392\u5E8F${u?"\uFF08\u5DF2\u542F\u7528\uFF09":""}</summary>
        <div class="extra-body">
          <div class="filter-bar">
            <div class="input-group">
              <label for="filterKeyword">\u5173\u952E\u8BCD</label>
              <input id="filterKeyword" type="text" name="keyword" class="input" value="${A(n.keyword)}" placeholder="\u6587\u4EF6\u540D\u641C\u7D22">
            </div>
            <div class="input-group">
              <label for="filterDateFrom">\u8D77\u59CB\u65E5\u671F</label>
              <input id="filterDateFrom" type="date" name="date_from" class="input" value="${A(n.dateFrom)}" min="2020-01-01">
            </div>
            <div class="input-group">
              <label for="filterDateTo">\u622A\u6B62\u65E5\u671F</label>
              <input id="filterDateTo" type="date" name="date_to" class="input" value="${A(n.dateTo)}" min="2020-01-01">
            </div>
            <div class="input-group">
              <label for="filterSort">\u6392\u5E8F</label>
              <select id="filterSort" name="sort" class="input">${c}</select>
            </div>
          </div>
          <div class="filter-actions">
            <button type="submit" class="btn btn-primary">\u7B5B\u9009</button>
            ${u?'<a href="/admin" class="btn btn-secondary">\u91CD\u7F6E</a>':""}
            <button type="submit" class="btn btn-secondary cleanup-btn" formaction="/admin/cleanup" formmethod="post"
              onclick="return confirm('\u786E\u8BA4\u6E05\u7406\u6240\u6709\u8FC7\u671F\u6587\u4EF6\uFF1F')">\u6E05\u7406\u8FC7\u671F\u6587\u4EF6</button>
          </div>
        </div>
      </details>
    </form>

    <div>${s||'<div class="empty-hint">\u6682\u65E0\u6587\u4EF6</div>'}</div>
    ${i>1?`<div class="pagination">\u7B2C ${r}/${i} \u9875 &middot; \u5171 ${t} \u4E2A\u6587\u4EF6</div>`:""}
    <div class="pagination">
      ${r>1?`<a href="${l(r-1)}">&larr; \u4E0A\u4E00\u9875</a>`:""}
      ${r<i?`<a href="${l(r+1)}">\u4E0B\u4E00\u9875 &rarr;</a>`:""}
    </div>`;return G(In,W(p),!0,a,"Cloudflare FileBox \u7BA1\u7406\u9762\u677F\uFF1A\u7BA1\u7406\u5DF2\u4E0A\u4F20\u7684\u6587\u4EF6\u3002")}function On(e,t=!1){let r=o=>o>0?String(Math.round(o/1048576*100)/100):"",n=`
    <div class="header">
      <div>
        <h1>\u7CFB\u7EDF\u8BBE\u7F6E</h1>
        <p>\u4FDD\u5B58\u540E\u7ACB\u5373\u751F\u6548\uFF0C\u65E0\u9700\u91CD\u65B0\u90E8\u7F72</p>
      </div>
      <div class="header-actions">
        <a href="/">\u9996\u9875</a>
        <a href="/admin">\u6587\u4EF6</a>
        <a href="/admin/logout">\u9000\u51FA</a>
      </div>
    </div>
    ${t?'<div class="form-success">\u5DF2\u4FDD\u5B58</div>':""}
    <form method="post" action="/admin/settings">
      <div class="input-group">
        <label for="maxFileSizeMb">\u5355\u6587\u4EF6\u4E0A\u9650\uFF08MB\uFF09</label>
        <input id="maxFileSizeMb" type="number" name="maxFileSizeMb" class="input" min="0.1" step="0.1" value="${r(e.config.maxSize)}">
        <div class="hint">\u6E05\u7A7A\u6216\u975E\u6CD5\u503C\u5C06\u4FDD\u6301\u5F53\u524D\u503C</div>
      </div>
      <div class="input-group">
        <label for="defaultExpireDays">\u9ED8\u8BA4\u6709\u6548\u671F\uFF08\u5929\uFF09</label>
        <input id="defaultExpireDays" type="number" name="defaultExpireDays" class="input" min="1" max="${3650}" value="${e.config.defaultExpireDays}">
      </div>
      <div class="input-group">
        <label for="maxTotalStorageMb">\u5168\u7AD9\u603B\u5360\u7528\u4E0A\u9650\uFF08MB\uFF09</label>
        <input id="maxTotalStorageMb" type="number" name="maxTotalStorageMb" class="input" min="0" step="0.1" value="${r(e.config.maxTotalStorage)}" placeholder="0 = \u4E0D\u9650\u5236">
        <div class="hint">\u5F53\u524D\u5DF2\u7528 ${ee(e.used)}\uFF1B\u8D85\u9650\u65F6\u65B0\u4E0A\u4F20\u8FD4\u56DE 507</div>
      </div>
      <div class="input-group">
        <label for="wallpaperUrl">\u81EA\u5B9A\u4E49\u58C1\u7EB8</label>
        <input id="wallpaperUrl" type="url" name="wallpaperUrl" class="input" maxlength="500" value="${A(e.config.wallpaperUrl)}" placeholder="https://example.com/bg.jpg">
        <div class="hint">\u586B\u5199\u56FE\u7247 URL\uFF1B\u7559\u7A7A\u4F7F\u7528\u9ED8\u8BA4\u968F\u673A\u56FE</div>
      </div>
      <div class="input-group">
        <label class="check-line" for="openUpload"><input id="openUpload" type="checkbox" name="openUpload" value="1"${e.config.openUpload?" checked":""}> \u5141\u8BB8\u6E38\u5BA2\u4E0A\u4F20</label>
      </div>
      <div class="input-group">
        <label class="check-line" for="turnstileEnabled"><input id="turnstileEnabled" type="checkbox" name="turnstileEnabled" value="1"${e.config.turnstileEnabled?" checked":""}${e.turnstileReady?"":" disabled"}> \u4E0A\u4F20\u9700\u8981\u4EBA\u673A\u6821\u9A8C\uFF08Turnstile\uFF09</label>
        <div class="hint">${e.turnstileReady?"\u5DF2\u914D\u7F6E\u7AD9\u70B9\u952E\u4E0E\u5BC6\u94A5":"\u672A\u914D\u7F6E TURNSTILE_SITE_KEY / TURNSTILE_SECRET\uFF0C\u6682\u4E0D\u53EF\u5F00\u542F"}</div>
      </div>
      <button type="submit" class="btn btn-primary">\u4FDD\u5B58\u8BBE\u7F6E</button>
    </form>`;return G("\u7CFB\u7EDF\u8BBE\u7F6E",W(n),!0,e.config.wallpaperUrl,"Cloudflare FileBox \u7CFB\u7EDF\u8BBE\u7F6E\u3002")}var Ua=/^[\w!#$%&'*.^`|~+-]+$/,$a=/^[!#-:<>-[\]-~]+$/,Oa=/^[ !#-:<-[\]-~]*$/,Nn=e=>{let t=0,r=e.length;for(;t<r;){let n=e.charCodeAt(t);if(n!==32&&n!==9)break;t++}for(;r>t;){let n=e.charCodeAt(r-1);if(n!==32&&n!==9)break;r--}return t===0&&r===e.length?e:e.slice(t,r)},jt=(e,t)=>{if(t&&e.indexOf(t)===-1)return{};let r=e.split(";"),n=Object.create(null);for(let o of r){let a=o.indexOf("=");if(a===-1)continue;let i=Nn(o.substring(0,a));if(t&&t!==i||!$a.test(i)||i in n)continue;let s=Nn(o.substring(a+1));if(s.startsWith('"')&&s.endsWith('"')&&(s=s.slice(1,-1)),Oa.test(s)&&(n[i]=de(s),t))break}return n};var Na=(e,t,r={})=>{if(!Ua.test(e))throw new Error("Invalid cookie name");let n=`${e}=${t}`;if(e.startsWith("__Secure-")&&!r.secure)throw new Error("__Secure- Cookie must have Secure attributes");if(e.startsWith("__Host-")){if(!r.secure)throw new Error("__Host- Cookie must have Secure attributes");if(r.path!=="/")throw new Error('__Host- Cookie must have Path attributes with "/"');if(r.domain)throw new Error("__Host- Cookie must not have Domain attributes")}for(let o of["domain","path","sameSite","priority"])if(r[o]&&/[;\r\n]/.test(r[o]))throw new Error(`${o} must not contain ";", "\\r", or "\\n"`);if(r&&typeof r.maxAge=="number"&&r.maxAge>=0){if(r.maxAge>3456e4)throw new Error("Cookies Max-Age SHOULD NOT be greater than 400 days (34560000 seconds) in duration.");n+=`; Max-Age=${r.maxAge|0}`}if(r.domain&&r.prefix!=="host"&&(n+=`; Domain=${r.domain}`),r.path&&(n+=`; Path=${r.path}`),r.expires){if(r.expires.getTime()-Date.now()>3456e7)throw new Error("Cookies Expires SHOULD NOT be greater than 400 days (34560000 seconds) in the future.");n+=`; Expires=${r.expires.toUTCString()}`}if(r.httpOnly&&(n+="; HttpOnly"),r.secure&&(n+="; Secure"),r.sameSite&&(n+=`; SameSite=${r.sameSite.charAt(0).toUpperCase()+r.sameSite.slice(1)}`),r.priority&&(n+=`; Priority=${r.priority.charAt(0).toUpperCase()+r.priority.slice(1)}`),r.partitioned){if(!r.secure)throw new Error("Partitioned Cookie must have Secure attributes");n+="; Partitioned"}return n},tt=(e,t,r)=>(t=encodeURIComponent(t),Na(e,t,r));var La=(e,t,r)=>{let n=e.req.raw.headers.get("Cookie");if(typeof t=="string"){if(!n)return;let a=t;return r==="secure"?a="__Secure-"+t:r==="host"&&(a="__Host-"+t),jt(n,a)[a]}return n?jt(n):{}};var Fa=(e,t,r)=>{let n;return r?.prefix==="secure"?n=tt("__Secure-"+e,t,{path:"/",...r,secure:!0}):r?.prefix==="host"?n=tt("__Host-"+e,t,{...r,path:"/",secure:!0,domain:void 0}):n=tt(e,t,{path:"/",...r}),n},Kt=(e,t,r,n)=>{let o=Fa(t,r,n);e.header("Set-Cookie",o,{append:!0})};var Ln=(e,t,r)=>{let n=La(e,t,r?.prefix);return Kt(e,t,"",{...r,maxAge:0}),n};async function Re(e,t,r){let n=j[t];return on(e,n.bucket,r,n.max,6e4)}async function be(e,t,r){if(!await Re(e,t,r))throw new x(429,j[t].message)}var ie="admin_session",Wt=null;async function za(e){let t=e.ADMIN_PASSWORD;return t?(Wt?.password!==t&&(Wt={password:t,hash:await It(t)}),Wt.hash):null}function zn(e){let t=[],r=e.headers.get("cookie")??"";for(let o of r.split(";")){let a=o.indexOf("=");if(a===-1||o.slice(0,a).trim()!==qe)continue;let i=o.slice(a+1).trim();if(i)try{t.push(decodeURIComponent(i).trim())}catch{t.push(i)}}let n=(e.headers.get("authorization")??"").trim();return n&&t.push(n.replace(/^Bearer\s+/i,"").trim()),t.filter(Boolean)}function rt(e,t){if(!t)return!1;let r=zn(e);if(!r.length)return!1;try{let n=JSON.parse(t);return!n.token||!n.expiresAt||n.expiresAt<=Date.now()?!1:r.some(o=>Bt(o,n.token))}catch{return!1}}async function nt(e,t){if(!zn(t).length)return!1;let r=await Nt(e.DB,ie).catch(()=>null);return rt(t,r)}async function ot(e,t){return nt(t,e.req.raw)}async function Hn(e,t,r){let n=await za(t);if(!n)return{success:!1,error:g.passwordUnconfigured,status:401};let o=$(e.req.raw.headers)||"unknown";if(!await Re(t.DB,"login",o))return{success:!1,error:j.login.message,status:429};if(!Bt(await It(r),n))return{success:!1,error:g.passwordWrong,status:401};let a=crypto.randomUUID();return await Xe(t.DB,ie,JSON.stringify({token:a,expiresAt:Date.now()+86400*1e3})),Kt(e,qe,a,{httpOnly:!0,secure:!0,sameSite:"Lax",maxAge:86400,path:"/"}),{success:!0}}async function qn(e,t){Ln(e,qe,{path:"/"}),await Xe(t.DB,ie,"").catch(()=>{})}async function at(e,t,r){if(!t.openUpload&&!await nt(e,r))throw new x(401,g.uploadDisabled)}var jn=e=>e.TURNSTILE_SITE_KEY?.trim()??"",se=e=>!!(e.TURNSTILE_SITE_KEY?.trim()&&e.TURNSTILE_SECRET?.trim());async function Xt(e,t,r,n){if(!t||!se(e)||await nt(e,r))return;let o=n?.trim()||(r.headers.get("x-turnstile-token")??"").trim();if(!o)throw new x(403,g.turnstileRequired);let a=new FormData;a.append("secret",e.TURNSTILE_SECRET.trim()),a.append("response",o);let i=$(r.headers);if(i&&a.append("remoteip",i),!(await(await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:a,signal:AbortSignal.timeout(5e3)}).catch(()=>null))?.json().catch(()=>null))?.success)throw new x(403,g.turnstileFailed)}var Yt=new TextEncoder,Zt=e=>Array.from(new Uint8Array(e)).map(t=>t.toString(16).padStart(2,"0")).join("");async function Jt(e){return Zt(await crypto.subtle.digest("SHA-256",typeof e=="string"?Yt.encode(e):e))}async function we(e,t){let r=typeof e=="string"?Yt.encode(e):e;return crypto.subtle.sign("HMAC",await crypto.subtle.importKey("raw",r,{name:"HMAC",hash:"SHA-256"},!1,["sign"]),Yt.encode(t))}async function Kn(e,t){let r=await we(`AWS4${e.accessKeySecret}`,t),n=await we(r,e.signingRegion),o=await we(n,"s3");return we(o,"aws4_request")}function Gn(){let e=new Date().toISOString().replace(/[:-]|\.\d{3}/g,"");return{stamp:e,day:e.slice(0,8)}}function Vt(e){return encodeURIComponent(e).replace(/[!'()*]/g,t=>"%"+t.charCodeAt(0).toString(16).toUpperCase())}function Qt(e,t){let r="/"+Vt(t.replace(/^\/+/,"")).replace(/%2F/g,"/");return(e.pathPrefix??"")+r}function it(e){return Object.entries(e).map(([t,r])=>[Vt(t),Vt(r)]).sort((t,r)=>t[0]<r[0]?-1:t[0]>r[0]?1:0).map(([t,r])=>`${t}=${r}`).join("&")}function Wn(e,t,r=""){return`${e.endpoint}${Qt(e,t)}${r?"?"+r:""}`}async function le(e,t,r,n,o,a){let{stamp:i,day:s}=Gn(),l=await Jt(a),c={host:new URL(e.endpoint).host,"x-amz-content-sha256":l,"x-amz-date":i,...o},u=h=>h.toLowerCase(),p=Object.keys(c).map(u).sort(),f=p.map(h=>`${h}:${String(c[Object.keys(c).find(b=>u(b)===h)]).trim()}`).join(`
`)+`
`,d=[t,Qt(e,r),it(n),f,p.join(";"),l].join(`
`),m=`${s}/${e.signingRegion}/s3/aws4_request`,w=`AWS4-HMAC-SHA256
${i}
${m}
${await Jt(d)}`,y=Zt(await we(await Kn(e,s),w));return fetch(Wn(e,r,it(n)),{method:t,headers:{...c,Authorization:`AWS4-HMAC-SHA256 Credential=${e.accessKeyId}/${m}, SignedHeaders=${p.join(";")}, Signature=${y}`},body:t==="GET"||t==="HEAD"||t==="DELETE"?void 0:a})}async function st(e,t,r,n={},o=3600){let{stamp:a,day:i}=Gn(),s=`${i}/${e.signingRegion}/s3/aws4_request`,l={"X-Amz-Algorithm":"AWS4-HMAC-SHA256","X-Amz-Credential":`${e.accessKeyId}/${s}`,"X-Amz-Date":a,"X-Amz-Expires":String(o),"X-Amz-SignedHeaders":"host",...n},c=[t,Qt(e,r),it(l),`host:${new URL(e.endpoint).host}
`,"host","UNSIGNED-PAYLOAD"].join(`
`),u=`AWS4-HMAC-SHA256
${a}
${s}
${await Jt(c)}`,p=Zt(await we(await Kn(e,i),u));return Wn(e,r,it({...l,"X-Amz-Signature":p}))}function Ae(e){let t=e.S3_ENDPOINT?.trim().replace(/\/+$/,""),r=e.S3_BUCKET?.trim(),n=e.S3_REGION?.trim(),o=e.S3_ACCESS_KEY_ID?.trim(),a=e.S3_ACCESS_KEY_SECRET?.trim();if(!t||!r||!n||!o||!a)return null;let i;try{i=new URL(t)}catch{return null}if(i.protocol!=="http:"&&i.protocol!=="https:")return null;let s=i.host.startsWith(`${r}.`),l=i.host.includes(".r2.cloudflarestorage.com")||n==="auto",c=!l&&!n.startsWith("oss-")?`oss-${n}`:n;return{kind:l?"r2":"oss",bucket:r,signingRegion:c,accessKeyId:o,accessKeySecret:a,endpoint:i.href.replace(/\/+$/,""),pathPrefix:s?"":`/${r}`}}function Yn(e){let t=e?Ae(e):null;if(!t)return"";try{return new URL(t.endpoint).origin}catch{return""}}var Ha=new TextEncoder,er=3600,qa=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21],ja=[3614090360,3905402710,606105819,3250441966,4118548399,1200080426,2821735955,4249261313,1770035416,2336552879,4294925233,2304563134,1804603682,4254626195,2792965006,1236535329,4129170786,3225465664,643717713,3921069994,3593408605,38016083,3634488961,3889429448,568446438,3275163606,4107603335,1163531501,2850285829,4243563512,1735328473,2368359562,4294588738,2272392833,1839030562,4259657740,2763975236,1272893353,4139469664,3200236656,681279174,3936430074,3572445317,76029189,3654602809,3873151461,530742520,3299628645,4096336452,1126891415,2878612391,4237533241,1700485571,2399980690,4293915773,2240044497,1873313359,4264355552,2734768916,1309151649,4149444226,3174756917,718787259,3951481745];function Ka(e){let t=e instanceof Uint8Array?e:new Uint8Array(e),r=t.byteLength,n=(r+8>>>6)+1<<6,o=new Uint8Array(n);o.set(t),o[r]=128;let a=new DataView(o.buffer),i=r*8;a.setUint32(n-8,i>>>0,!0),a.setUint32(n-4,Math.floor(i/4294967296),!0);let s=new Uint32Array(16),l=1732584193,c=4023233417,u=2562383102,p=271733878;for(let w=0;w<n;w+=64){for(let S=0;S<16;S++)s[S]=a.getUint32(w+S*4,!0);let y=l,h=c,b=u,v=p;for(let S=0;S<64;S++){let T,C;S<16?(T=h&b|~h&v,C=S):S<32?(T=v&h|~v&b,C=(5*S+1)%16):S<48?(T=h^b^v,C=(3*S+5)%16):(T=b^(h|~v),C=7*S%16);let E=y+T+ja[S]+s[C]>>>0,R=qa[S],I=(E<<R|E>>>32-R)>>>0,N=h+I>>>0;y=v,v=b,b=h,h=N}l=l+y>>>0,c=c+h>>>0,u=u+b>>>0,p=p+v>>>0}let f=new Uint8Array(16),d=new DataView(f.buffer);d.setUint32(0,l,!0),d.setUint32(4,c,!0),d.setUint32(8,u,!0),d.setUint32(12,p,!0);let m="";for(let w of f)m+=String.fromCharCode(w);return btoa(m)}function Xn(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}function tr(e){let t=typeof e=="string"?Ha.encode(e):e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength),r=new Uint8Array(t.byteLength);return r.set(t),r.buffer}function Jn(e){let t=(r,n)=>new RegExp(`<${n}>([^<]*)</${n}>`).exec(r)?.[1]??"";return{presignPut:r=>st(e,"PUT",r,{},er),presignGet:(r,n)=>{let o={};return n&&(o["response-content-disposition"]=fe(n)),st(e,"GET",r,o,er)},presignPart:(r,n,o)=>st(e,"PUT",r,{partNumber:String(o),uploadId:n},er),async put(r,n,o){let a=await le(e,"PUT",r,{},{"content-type":o},tr(n));if(!a.ok)throw new Error(`S3 put failed: ${a.status} ${(await a.text()).slice(0,200)}`)},async head(r){let n=await le(e,"HEAD",r,{},{},"");if(n.status===404)return null;if(!n.ok)throw new Error(`S3 head failed: ${n.status}`);await n.body?.cancel().catch(()=>{});let o=n.headers.get("last-modified");return{size:Number(n.headers.get("content-length")||0),etag:n.headers.get("etag")??"",uploaded:o?new Date(o):new Date}},async delete(r){for(let n=0;n<r.length;n+=1e3){let a=`<Delete><Quiet>true</Quiet>${r.slice(n,n+1e3).map(p=>`<Object><Key>${Xn(p)}</Key></Object>`).join("")}</Delete>`,i=tr(a),s={"content-type":"application/xml","content-md5":Ka(i)},l=await le(e,"POST","",{delete:""},s,i);if(!l.ok)throw new Error(`S3 delete failed: ${l.status} ${(await l.text()).slice(0,200)}`);let c=await l.text(),u=/<Error>[\s\S]*?<Code>([^<]*)<\/Code>/.exec(c)?.[1];if(u)throw new Error(`S3 delete error: ${u}`)}},async initMultipart(r,n){let o=await le(e,"POST",r,{uploads:""},{"content-type":n},"");if(!o.ok)throw new Error(`S3 initiate multipart failed: ${o.status} ${(await o.text()).slice(0,200)}`);let a=t(await o.text(),"UploadId");if(!a)throw new Error("S3 initiate multipart: missing UploadId");return a},async completeMultipart(r,n,o){let a=`<CompleteMultipartUpload>${o.map(l=>`<Part><PartNumber>${l.partNumber}</PartNumber><ETag>"${Xn(l.etag.replace(/^"|"$/g,""))}"</ETag></Part>`).join("")}</CompleteMultipartUpload>`,i=await le(e,"POST",r,{uploadId:n},{"content-type":"application/xml"},tr(a)),s=await i.text();if(!i.ok||/<Error>/.test(s))throw new Error(`S3 complete multipart failed: ${i.status} ${s.slice(0,200)}`);if(!t(s,"ETag"))throw new Error("S3 complete multipart: missing ETag")},async abortMultipart(r,n){let o=await le(e,"DELETE",r,{uploadId:n},{},"");if(!(o.ok||o.status===404))throw new Error(`S3 abort multipart failed: ${o.status} ${(await o.text()).slice(0,200)}`)}}}var Vn="public, max-age=31536000, immutable",Ga={"Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"},Wa=["newest","oldest","largest","smallest","mostDownloaded","leastDownloaded"];function Xa(e){let t=Yn(e),r=["'self'","https://cloudflareinsights.com","https://challenges.cloudflare.com"],n=["'self'","data:","blob:","https:","https://t.alcy.cc","https://q1.qlogo.cn"];return t&&(r.push(t),n.push(t)),`default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://cdnstatic.tencentcs.com https://challenges.cloudflare.com; connect-src ${r.join(" ")}; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src ${n.join(" ")}; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self';`}function lt(e,t={}){let r=n=>{for(let[o,a]of Object.entries(Ga))n.set(o,a);n.set("Content-Security-Policy",Xa(t.env)),t.varyOrigin&&n.set("Vary","Origin"),t.apiPath&&!n.has("Cache-Control")&&n.set("Cache-Control","no-store")};try{return r(e.headers),e}catch{let n=new Headers(e.headers);return r(n),new Response(e.body,{status:e.status,statusText:e.statusText,headers:n})}}function Zn(e,t,r){if(e.status!==200)return e;let n=new Headers(e.headers);return n.set("Cache-Control",`public, max-age=${t}, s-maxage=${t}${r?`, stale-while-revalidate=${r}`:""}`),new Response(e.body,{status:e.status,statusText:e.statusText,headers:n})}function ct(e){e.header("Cache-Control","no-store")}function O(e,t){let r=e.req.param(t)??"";try{return decodeURIComponent(r)}catch{return r}}function rr(e){return new URL(e.req.url).origin}function Qn(e){let t=e.req.query("sort")??"newest";return{keyword:(e.req.query("keyword")??"").trim().slice(0,100),dateFrom:(e.req.query("date_from")??"").trim().slice(0,10),dateTo:(e.req.query("date_to")??"").trim().slice(0,10),sort:Wa.includes(t)?t:"newest"}}function Ya(e,t){return`public, max-age=${e}, s-maxage=${e}${t?`, stale-while-revalidate=${t}`:""}`}var _e="x-fcb-cached-at";function ro(){return typeof caches<"u"&&typeof caches.open=="function"}function Ja(e){if(e.req.method!=="GET"||e.req.header("Authorization")||e.req.header("Cookie"))return!1;let t=e.req.header("Cache-Control");return!t||!/no-store|no-cache/i.test(t)}function nr(e){if(!e.headers.has(_e))return e;let t=new Headers(e.headers);return t.delete(_e),new Response(e.body,{status:e.status,statusText:e.statusText,headers:t})}function eo(e,t){let r=new Headers(t);return r.set(_e,String(Date.now())),new Response(e.body,{status:e.status,statusText:e.statusText,headers:r})}function to(e,t){let r=t.then(()=>{},()=>{});try{return e.executionCtx.waitUntil(r),Promise.resolve()}catch{return r}}async function no(e,t,r,n){if(!Ja(e)){let d=await t();return d.status!==200?d:new Response(d.body,{status:d.status,statusText:d.statusText,headers:n(d)})}let o=await caches.open("fcb-edge"),a=new URL(e.req.url);r.ignoreQuery&&(a.search="");let i=new Request(a.toString(),{method:"GET"}),s=await o.match(i).catch(()=>{});if(s){if(!r.swr)return nr(s);let d=Number(s.headers.get(_e));if(Number.isFinite(d)&&d>0){let m=Date.now()-d;if(m<=r.ttlMs)return nr(s);if(m<=r.ttlMs+r.swr*1e3){let w=(async()=>{try{let y=await t();if(y.status!==200)return;await o.put(i,eo(y,n(y))).catch(()=>{})}catch{}})();return to(e,w),nr(s)}}}let l=await t();if(l.status!==200)return l;let c=n(l),u=eo(l,c),p=new Headers(c);p.delete(_e);let f=new Response(u.clone().body,{status:l.status,statusText:l.statusText,headers:p});return await to(e,o.put(i,u).catch(()=>{})),f}function oo(e,t,r,n={}){return ro()?no(e,r,{...n,ttlMs:t*1e3},o=>{let a=new Headers(o.headers);return a.set("Cache-Control",Ya(t,n.swr)),a}):r().then(o=>Zn(o,t,n.swr))}function or(e,t){return ro()?no(e,t,{ttlMs:0},r=>new Headers(r.headers)):t()}var Mo=null;async function Io(e,t=200){return Mo??=Promise.resolve().then(()=>(Po(),Do)).then(n=>n.default),(await Mo)(e,"gif",{scale:Math.max(1,Math.floor(t/29))})}async function mi(e){let t=await D(e);return new Response(Un({chunkThreshold:Math.min(t.maxSize,8388608),maxFileSize:t.maxSize,defaultExpireDays:t.defaultExpireDays,turnstileSiteKey:t.turnstileEnabled&&se(e)?jn(e):"",wallpaperUrl:t.wallpaperUrl}),{headers:{"Content-Type":"text/html; charset=UTF-8"}})}function Bo(e){e.get("/",t=>oo(t,300,()=>mi(t.env),{swr:600,ignoreQuery:!0})),e.get("/r",async t=>{let r=(t.req.query("code")??"").trim();return r?t.redirect(`/r/${encodeURIComponent(r)}`):(t.header("Cache-Control","private, max-age=30"),t.html(Qe(void 0,(await D(t.env)).wallpaperUrl)))}),e.get("/r/:code",async t=>{let r=O(t,"code");if(!K(r)){ct(t);let u="";try{u=(await D(t.env)).wallpaperUrl}catch{u=""}return t.html(Qe(r,u))}let n=`${t.req.header("sec-purpose")??""} ${t.req.header("purpose")??""}`.toLowerCase(),o=t.req.method==="GET"&&!n.includes("prefetch")&&!n.includes("prerender"),{file:a,settings:i,counted:s}=await an(t.env.DB,r,oe,o),l=he(i);if(!a)return ct(t),await Re(t.env.DB,"lookup",$(t.req.raw.headers)||"unknown")?t.html(Qe(r,l.wallpaperUrl)):t.html(X(g.operationFailed,"\u67E5\u8BE2\u5931\u8D25\u6B21\u6570\u8FC7\u591A\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5",l.wallpaperUrl),429);let c=rr(t);return a.isText?(ct(t),o?s?t.html(xe(a,c,l.wallpaperUrl,{text:a.textBody})):t.html(xe(a,c,l.wallpaperUrl,{error:"\u8BE5\u5185\u5BB9\u5DF2\u8FBE\u6700\u5927\u67E5\u770B\u6B21\u6570\u3002"})):a.maxDownloads>=0&&a.downloadCount>=a.maxDownloads?t.html(xe(a,c,l.wallpaperUrl,{error:"\u8BE5\u5185\u5BB9\u5DF2\u8FBE\u6700\u5927\u67E5\u770B\u6B21\u6570\u3002"})):t.html(xe(a,c,l.wallpaperUrl,{text:a.textBody}))):(t.header("Cache-Control","public, max-age=0, s-maxage=30, stale-while-revalidate=60"),t.html(xe(a,c,l.wallpaperUrl)))}),e.get("/qrcode/:code",async t=>{let r=O(t,"code");if(!K(r))return t.body(null,404);let n=await Io(`${rr(t)}/r/${r}`,200),o=new ArrayBuffer(n.byteLength);return new Uint8Array(o).set(n),new Response(o,{headers:{"Content-Type":"image/gif","Cache-Control":"public, max-age=3600"}})})}function Uo(e){e.get("/robots.txt",t=>or(t,async()=>new Response(`User-agent: *
Allow: /
`,{headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"public, max-age=3600"}}))),e.get("/static/home.js",t=>or(t,async()=>new Response(Je,{headers:{"Content-Type":"application/javascript; charset=utf-8","Cache-Control":Vn,"X-Content-Type-Options":"nosniff"}})))}function hi(e){let t=e.get("content-length");if(t===null||!/^\d+$/.test(t))return null;let r=Number(t);return Number.isSafeInteger(r)?r:null}function mt(e,t,r){let n=hi(e.headers);if(!(n===null||n<=t))throw new x(413,typeof r=="function"?r(t):r)}async function ur(e,t,r){mt(e,t,r);let n=await e.arrayBuffer();if(n.byteLength>t)throw new x(413,typeof r=="function"?r(t):r);return new Uint8Array(n)}async function dr(e,t=!1){let r=o=>g.bodyTooLarge(Math.floor(o/1024));mt(e,65536,r);let n=await e.arrayBuffer();if(!n.byteLength){if(t)return{};throw new x(422,g.bodyRequired)}if(n.byteLength>65536)throw new x(413,r(65536));try{let o=JSON.parse(new TextDecoder().decode(n));if(o&&typeof o=="object"&&!Array.isArray(o))return o}catch{}if(t)return{};throw new x(422,g.bodyRequired)}function gi(e,t){return{kind:e,presignPut:r=>t.presignPut(r),presignGet:(r,n)=>t.presignGet(r,n),presignPart:(r,n,o)=>t.presignPart(r,n,o),initMultipart:(r,n)=>t.initMultipart(r,n),completeMultipart:(r,n,o)=>t.completeMultipart(r,n,o),abortMultipart:(r,n)=>t.abortMultipart(r,n),uploadPart:async()=>{throw new Error("part upload requires object binding")},put:(r,n,o)=>t.put(r,n,o),head:r=>t.head(r),delete:r=>t.delete(r),get:async()=>null}}function xi(e){return{kind:"r2",presignPut:async()=>null,presignGet:async()=>null,presignPart:async()=>null,initMultipart:async(t,r)=>(await e.createMultipartUpload(t,{httpMetadata:{contentType:r}})).uploadId,completeMultipart:async(t,r,n)=>{await e.resumeMultipartUpload(t,r).complete(n)},abortMultipart:async(t,r)=>{try{await e.resumeMultipartUpload(t,r).abort()}catch(n){if(!/not\s*found|404|NoSuchUpload/i.test(String(n)))throw n}},uploadPart:async(t,r,n,o)=>(await e.resumeMultipartUpload(t,r).uploadPart(n,o)).etag,put:async(t,r,n)=>{await e.put(t,r,{httpMetadata:{contentType:n}})},head:async t=>{let r=await e.head(t);return r?{size:r.size,etag:r.httpEtag,uploaded:r.uploaded}:null},delete:async t=>{for(let r=0;r<t.length;r+=1e3)await e.delete(t.slice(r,r+1e3))},get:(t,r)=>e.get(t,r?{range:r}:void 0)}}function Me(e){return Ae(e)?.kind??(e.FILE_STORE?"r2":null)}function pr(e,t){let r=Ae(e);return!!(r&&r.kind===t)}function P(e,t){let r=Ae(e);return r&&r.kind===t?gi(t,Jn(r)):t==="r2"&&e.FILE_STORE?xi(e.FILE_STORE):null}function ht(e,t){let r=e[t];return typeof r=="string"?r:""}function fr(e){return $(e.headers)||"unknown"}function vi(e){return e<=8388608?"single":"multipart"}async function $o(e,t,r){if(t.maxTotalStorage<=0)return;let n=await bn(e.DB);if(n+r>t.maxTotalStorage)throw new x(507,g.quotaExceeded(Math.ceil(n/1048576),Math.ceil(t.maxTotalStorage/1048576)))}async function Ei(e,t){if(t){if(!K(t))throw new x(422,g.codeFormat);if(await Lt(e.DB,t))throw new x(409,g.codeTaken);return t}for(let r=0;r<30;r++){let n=Mt();if(!await Lt(e.DB,n))return n}throw new x(500,g.codeGenerateFailed)}function Si(e,t){if(!Array.isArray(e))throw new x(422,g.uploadPartMissing(1));let r=new Set,n=[];for(let o of e){if(!o||typeof o!="object")throw new x(422,g.uploadPartInvalid);let a=o,i=Number(a.partNumber),s=typeof a.etag=="string"?a.etag.trim():"";if(!Number.isInteger(i)||i<1||i>t||!s||r.has(i))throw new x(422,g.uploadPartInvalid);r.add(i),n.push({partNumber:i,etag:s})}for(let o=1;o<=t;o++)if(!r.has(o))throw new x(422,g.uploadPartMissing(o));return n.sort((o,a)=>o.partNumber-a.partNumber),n}async function Oo(e,t){let r=await D(e);await at(e,r,t);let n=await dr(t);await Xt(e,r.turnstileEnabled,t,ht(n,"turnstile")||void 0);let o=Number(n.size);if(!Number.isSafeInteger(o)||o<=0)throw new x(422,g.invalidFileSize);if(o>r.maxSize)throw Yr(r.maxSize);let a=Me(e),i=a?P(e,a):null;if(!a||!i)throw new x(503,g.storageUnconfigured);let s=Gr(ht(n,"name")),l=Wr(ht(n,"mime")),c=Ut(n,r),u=ht(n,"code").trim();if(u&&!K(u))throw new x(422,g.codeFormat);let p=fr(t),f=pr(e,a),d=f?vi(o):"multipart",m=d==="single"?1:Math.ceil(o/8388608),w=Date.now(),y=u?1:5,h={bucket:j.upload.bucket,ip:p,max:j.upload.max,windowMs:6e4};for(let b=0;b<y;b++){let v=u||Mt(),S=M(v),T=crypto.randomUUID(),C="",E={id:T,code:v,filename:s,size:o,mimeType:l,expireAt:c.expireAt,maxDownloads:c.maxDownloads,createdAt:w,expiresAt:w+18e5,clientIp:p,storage:a,partSize:8388608,totalParts:m};try{let R,I;if(d==="single"){if(R=await i.presignPut(S)??"",!R)throw new x(500,g.operationFailed)}else if(C=await i.initMultipart(S,l),f){I=[];for(let L=1;L<=m;L++){let xt=await i.presignPart(S,C,L);if(!xt)throw new x(500,g.operationFailed);I.push({partNumber:L,url:xt})}}let N=await ln(e.DB,{...E,remoteUploadId:C,mode:d},h,r.maxTotalStorage);if(N.status==="ok")return d==="single"?{uploadId:T,code:v,storage:a,mode:d,uploadUrl:R,partSize:8388608,totalParts:m}:f?{uploadId:T,code:v,storage:a,mode:d,partSize:8388608,totalParts:m,parts:I}:{uploadId:T,code:v,storage:a,mode:d,partSize:8388608,totalParts:m};if(N.status==="conflict"&&!u){C&&await i.abortMultipart(S,C).catch(()=>{});continue}throw N.status==="rate"?new x(429,j.upload.message):N.status==="quota"?new x(507,g.quotaExceeded(Math.ceil(N.used/1048576),Math.ceil(r.maxTotalStorage/1048576))):new x(409,g.codeTaken)}catch(R){throw C&&await i.abortMultipart(S,C).catch(()=>{}),R instanceof x?R:new x(502,g.operationFailed)}}throw new x(500,g.codeGenerateFailed)}async function No(e,t,r,n){let o=await Ft(e.DB,t);if(!o||o.expiresAt<=Date.now())throw new x(404,g.uploadMissing);if(o.storage!=="r2"||pr(e,"r2"))throw new x(409,g.operationFailed);if(!Number.isInteger(r)||r<0||r>=o.totalParts)throw new x(422,g.uploadPartInvalid);let a=r===o.totalParts-1?o.size-o.partSize*r:o.partSize;if(a<=0)throw new x(422,g.uploadPartInvalid);let i=n.headers.get("content-length");if(i!==null){if(!/^\d+$/.test(i))throw new x(422,g.uploadPartMismatch);if(Number(i)!==a)throw new x(422,g.uploadPartMismatch)}let s;if(i!==null&&Number(i)===a&&n.body)s=n.body;else{let u=await ur(n,a,g.uploadPartTooLarge);if(u.byteLength!==a)throw new x(422,g.uploadPartMismatch);s=u}let l=P(e,"r2");if(!l)throw new x(503,g.storageUnconfigured);let c=await l.uploadPart(M(o.code),o.remoteUploadId,r+1,s);return{ok:!0,index:r,etag:c}}async function Lo(e,t,r){let n=await Ft(e.DB,t);if(!n||n.expiresAt<=Date.now())throw new x(404,g.uploadMissing);let o=P(e,n.storage);if(!o)throw new x(503,g.storageUnconfigured);let a=M(n.code);if(n.mode==="multipart"){let s=await dr(r,!0),l=Si(s.parts,n.totalParts);await o.completeMultipart(a,n.remoteUploadId,l)}let i=await o.head(a);if(!i||i.size!==n.size)throw await o.delete([a]).catch(()=>{}),await cn(e.DB,n.id).catch(()=>{}),new x(422,g.uploadSizeMismatch(i?.size??0,n.size));return await un(e.DB,n,{filename:n.filename,size:i.size,mimeType:n.mimeType}),{code:n.code,filename:n.filename,size:i.size}}async function Fo(e,t){let r=await Ye(e.DB,t);if(r){let n=P(e,r.storage);if(n){let o=M(r.code);r.remoteUploadId?await n.abortMultipart(o,r.remoteUploadId).catch(()=>{}):await n.delete([o]).catch(()=>{})}}return{ok:!0}}async function zo(e,t){let r=await D(e);await at(e,r,t),mt(t,2162688,u=>g.bodyTooLarge(Math.floor(u/1024)));let n=await t.formData().catch(()=>null);if(!n)throw new x(422,g.bodyRequired);let o={};n.forEach((u,p)=>{typeof u=="string"&&(o[p]=u)});let a=o.text??"";if(!a.trim())throw new x(422,g.textEmpty);let i=new TextEncoder().encode(a).length;if(i>524288)throw new x(400,g.textTooLong(Math.floor(524288/1024)));await Xt(e,r.turnstileEnabled,t,o["cf-turnstile-response"]),await be(e.DB,"upload",fr(t)),await $o(e,r,i);let s=Ut(o,r),l=await Ei(e,(o.code??"").trim()),c=Xr(a);return await dn(e.DB,{code:l,filename:c,size:i,expireAt:s.expireAt,maxDownloads:s.maxDownloads,clientIp:$(t.headers),storage:Me(e)??"oss",text:a}),{code:l,filename:c,size:i}}function Ci(e){return e.byteLength<12?!1:String.fromCharCode(e[0],e[1],e[2],e[3])==="RIFF"&&String.fromCharCode(e[8],e[9],e[10],e[11])==="WEBP"}async function Ho(e,t,r){let n=await D(e);await at(e,n,r),await be(e.DB,"upload",fr(r));let o=await re(e.DB,t);if(!o)throw new x(404,g.notFound);if(o.hasThumb)throw new x(409,g.thumbExists);let a=await ur(r,131072,g.thumbTooLarge);if(a.byteLength===0)throw new x(422,g.thumbEmpty);if(!Ci(a))throw new x(415,g.thumbNotWebp);await $o(e,n,a.byteLength);let i=P(e,o.storage);if(!i)throw new x(503,g.storageUnconfigured);if(await i.put(Q(t),a,"image/webp"),!await fn(e.DB,t))throw new x(409,g.thumbExists);return{ok:!0}}async function qo(e,t){let r=await re(e.DB,t);if(!r||!r.hasThumb)return null;let n=P(e,r.storage);if(!n)return null;let o=await n.presignGet(Q(t));if(o)return new Response(null,{status:302,headers:{Location:o,"Cache-Control":"private, max-age=3600"}});let a=await n.get(Q(t));return a?new Response(a.body,{headers:{"Content-Type":"image/webp","Content-Length":String(a.size),"Cache-Control":"private, max-age=3600",ETag:a.httpEtag}}):null}var Ie=new TextEncoder,jo=new TextDecoder;function hr(e){let t=e instanceof Uint8Array?e:new Uint8Array(e),r="";for(let n=0;n<t.length;n++)r+=String.fromCharCode(t[n]);return btoa(r).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}function mr(e){let t=e.length%4?"=".repeat(4-e.length%4):"",r=atob(e.replace(/-/g,"+").replace(/_/g,"/")+t),n=new Uint8Array(new ArrayBuffer(r.length));for(let o=0;o<r.length;o++)n[o]=r.charCodeAt(o);return n}var Ti=hr(Ie.encode(JSON.stringify({alg:"HS256",typ:"JWT"}))),ye=new Map;function Ko(e){let t=ye.get(e);if(t)return t;let r=crypto.subtle.importKey("raw",Ie.encode(e),{name:"HMAC",hash:"SHA-256"},!1,["sign","verify"]).catch(n=>{throw ye.delete(e),n});if(ye.size>=8){let n=ye.keys().next().value;n!==void 0&&ye.delete(n)}return ye.set(e,r),r}async function Go(e,t){let r=`${Ti}.${hr(Ie.encode(JSON.stringify(e)))}`,n=await crypto.subtle.sign("HMAC",await Ko(t),Ie.encode(r));return`${r}.${hr(n)}`}async function Wo(e,t){try{if(!e||e.length>4096)return null;let r=e.split(".");if(r.length!==3)return null;let[n,o,a]=r,i=JSON.parse(jo.decode(mr(n)));if(!i||i.alg!=="HS256"||!await crypto.subtle.verify("HMAC",await Ko(t),mr(a),Ie.encode(`${n}.${o}`)))return null;let l=JSON.parse(jo.decode(mr(o)));if(!l||typeof l!="object"||Array.isArray(l))return null;let c=l.exp;return typeof c!="number"||!Number.isFinite(c)||Date.now()>=c*1e3?null:l}catch{return null}}var Xo="dl_session";function Be(e,t,r){return new Response(X(e,t,""),{status:r,headers:{"Content-Type":"text/html; charset=utf-8"}})}function Ai(e,t,r){let n=e.trim();if(n.startsWith('"')||n.startsWith("W/"))return n===t;let o=Date.parse(n);return Number.isNaN(o)?!1:Math.floor(o/1e3)===Math.floor(r.getTime()/1e3)}function _i(e,t){let r=e.headers.get("cookie")??"";for(let n of r.split(";")){let o=n.indexOf("=");if(o===-1||n.slice(0,o).trim()!==t)continue;let a=n.slice(o+1).trim();if(a)try{return decodeURIComponent(a)}catch{return a}}return null}function ki(e,t,r){return`${Xo}=${encodeURIComponent(e)}; Path=/api/stream; HttpOnly;${r?" Secure;":""} SameSite=Lax; Max-Age=${t}`}async function Yo(e,t,r){if(!K(r))return Be(g.notFound,"\u8BE5\u6587\u4EF6\u53EF\u80FD\u5DF2\u88AB\u6E05\u7406",404);if(t.method==="HEAD"){let c=await re(e.DB,r);return c?new Response(null,{status:200,headers:{"Content-Type":c.mimeType||"application/octet-stream","Content-Disposition":fe(c.filename),"Accept-Ranges":"bytes","Cache-Control":"no-store","Content-Length":String(c.size)}}):(await be(e.DB,"lookup",$(t.headers)||"unknown"),Be(g.notFound,"\u8BE5\u6587\u4EF6\u53EF\u80FD\u5DF2\u88AB\u6E05\u7406",404))}let n=await pn(e.DB,r);if(!n)return await re(e.DB,r)?Be(g.maxExceeded,"\u8BE5\u6587\u4EF6\u7684\u4E0B\u8F7D\u6B21\u6570\u5DF2\u7528\u5B8C",403):(await be(e.DB,"lookup",$(t.headers)||"unknown"),Be(g.notFound,"\u8BE5\u6587\u4EF6\u53EF\u80FD\u5DF2\u88AB\u6E05\u7406",404));if(n.isText)return new Response(n.textBody,{headers:{"Content-Type":n.mimeType||"text/plain","Content-Disposition":fe(n.filename),"Accept-Ranges":"bytes","Cache-Control":"no-store","Content-Length":String(new TextEncoder().encode(n.textBody).byteLength)}});let o=P(e,n.storage);if(!o)return Be(g.notFound,"\u8BE5\u6587\u4EF6\u6240\u5728\u5B58\u50A8\u672A\u914D\u7F6E",404);let a=await o.presignGet(M(r),n.filename);if(a)return new Response(null,{status:302,headers:{Location:a,"Cache-Control":"no-store"}});let i=await Ht(e.DB),s=Math.floor(36e5/1e3),l=await Go({purpose:"download",code:r,exp:Math.floor(Date.now()/1e3)+s},i);return new Response(null,{status:302,headers:{Location:`/api/stream/${encodeURIComponent(r)}`,"Set-Cookie":ki(l,s,new URL(t.url).protocol==="https:"),"Cache-Control":"no-store"}})}async function Jo(e,t,r){let n=_i(t,Xo);if(!K(r)||!n)return new Response("Not Found",{status:404});let o=await Ht(e.DB),a=await Wo(n,o);if(!a||a.purpose!=="download"||a.code!==r)return new Response("Not Found",{status:404});let i=await re(e.DB,r);if(!i)return new Response("Not Found",{status:404});let s=P(e,i.storage);if(!s)return new Response("Not Found",{status:404});let l=await s.presignGet(M(r),i.filename);if(l)return new Response(null,{status:302,headers:{Location:l}});let c=M(r),u=t.method==="HEAD",p=Jr(t.headers.get("range"),i.size);if(p==="unsatisfiable")return new Response(null,{status:416,headers:{"Content-Range":`bytes */${i.size}`,"Accept-Ranges":"bytes"}});if(p&&t.headers.get("if-range")){let m=await s.head(c);m&&!Ai(t.headers.get("if-range"),m.etag,m.uploaded)&&(p=null)}let f=new Headers({"Content-Type":i.mimeType||"application/octet-stream","Content-Disposition":fe(i.filename),"Accept-Ranges":"bytes","Cache-Control":"no-store"});if(u){let m=await s.head(c);return m?(f.set("Content-Length",String(p?p.length:m.size)),f.set("ETag",m.etag),f.set("Last-Modified",m.uploaded.toUTCString()),p&&f.set("Content-Range",`bytes ${p.offset}-${p.offset+p.length-1}/${m.size}`),new Response(null,{status:p?206:200,headers:f})):new Response("Not Found",{status:404})}let d=await s.get(c,p??void 0);return d?(f.set("Content-Length",String(p?p.length:d.size)),f.set("ETag",d.httpEtag),f.set("Last-Modified",d.uploaded.toUTCString()),p&&f.set("Content-Range",`bytes ${p.offset}-${p.offset+p.length-1}/${i.size}`),new Response(d.body,{status:p?206:200,headers:f})):new Response("Not Found",{status:404})}function Vo(e){e.post("/api/uploads/plan",async t=>t.json(await Oo(t.env,t.req.raw))),e.post("/api/uploads/:id/complete",async t=>t.json(await Lo(t.env,O(t,"id"),t.req.raw))),e.post("/api/uploads/:id/abort",async t=>t.json(await Fo(t.env,O(t,"id")))),e.put("/api/uploads/:id/parts/:index",async t=>{let r=Number(O(t,"index"));if(!Number.isInteger(r))throw new x(422,g.uploadPartInvalid);return t.json(await No(t.env,O(t,"id"),r,t.req.raw))}),e.post("/api/text",async t=>{try{let r=await zo(t.env,t.req.raw);return t.redirect(`/r/${encodeURIComponent(r.code)}`,303)}catch(r){let n=await D(t.env).catch(()=>({wallpaperUrl:""})),o=je(r,500);return t.html(X("\u64CD\u4F5C\u5931\u8D25",Se(r,g.operationFailed),n.wallpaperUrl),o)}}),e.post("/api/thumb/:code",async t=>t.json(await Ho(t.env,O(t,"code"),t.req.raw))),e.get("/api/thumb/:code",async t=>{let r=await qo(t.env,O(t,"code"));return r||t.json({error:g.notFound},404)}),e.on(["GET","HEAD"],"/api/download/:code",async t=>Yo(t.env,t.req.raw,O(t,"code"))),e.on(["GET","HEAD"],"/api/stream/:code",async t=>Jo(t.env,t.req.raw,O(t,"code"))),e.get("/api/health",async t=>{let r=await D(t.env);return t.json({ok:!0,storage:Me(t.env),maxFileSize:r.maxSize,defaultExpireDays:r.defaultExpireDays,openUpload:r.openUpload,turnstileConfigured:se(t.env)})})}async function gt(e){let t=[],r=0,n=0;for(;;){let o=await gn(e.DB,100);if(!o.length)break;let a=new Map;for(let s of o){let l=a.get(s.storage)??{keys:[],codes:[]};s.isText||l.keys.push(M(s.code)),s.hasThumb&&l.keys.push(Q(s.code)),l.codes.push(s.code),a.set(s.storage,l)}let i=0;for(let[s,l]of a)try{let c=P(e,s);c&&l.keys.length&&await c.delete(l.keys),await hn(e.DB,l.codes),r+=l.codes.length,i+=l.codes.length}catch(c){t.push(`expired:${String(c)}`)}if(!i)break}for(;;){let o=await wn(e.DB,50);if(!o.length)break;let a=0;for(let i of o){let s=await Ye(e.DB,i.id,Date.now()).catch(()=>null);if(!s)continue;a+=1,n+=1;let l=P(e,s.storage);if(l)try{let c=M(s.code);s.remoteUploadId?await l.abortMultipart(c,s.remoteUploadId).catch(()=>{}):await l.delete([c]).catch(()=>{})}catch(c){t.push(`upload:${String(c)}`)}}if(!a)break}return await yn(e.DB).catch(o=>t.push(`rate:${String(o)}`)),{expiredFiles:r,expiredUploads:n,errors:t}}var Zo="private, max-age=5",ue=()=>`?_=${Date.now()}`;function Qo(e,t){if(typeof e!="string"||e.trim()==="")return;let r=Number(e);if(!(!Number.isFinite(r)||r<0||!t&&r===0))return Math.round(r*1024*1024)}function ea(e){e.get("/admin",async t=>{t.header("Cache-Control",Zo);let r=Qn(t),n=Math.max(1,Math.floor(Number(t.req.query("page"))||1)),o=await zt(t.env.DB,n,50,r,oe,ie),a=he(o.settings);if(!rt(t.req.raw,o.session))return t.html(et(void 0,a.wallpaperUrl));let i=Math.max(1,Math.ceil(o.total/50));return n>i&&(n=i,o=await zt(t.env.DB,n,50,r,oe,ie)),t.html($n(o.files,o.total,n,r,{used:o.used,limit:a.maxTotalStorage},a.wallpaperUrl))}),e.get("/admin/settings",async t=>{t.header("Cache-Control",Zo);let r=await xn(t.env.DB,oe,ie),n=he(r.settings);return rt(t.req.raw,r.session)?t.html(On({config:n,used:r.used,turnstileReady:se(t.env)},t.req.query("saved")==="1")):t.html(et(void 0,n.wallpaperUrl))}),e.post("/admin/settings",async t=>{if(!await ot(t,t.env))return t.redirect(`/admin${ue()}`,303);let r=await t.req.parseBody(),n={openUpload:r.openUpload==="1",turnstileEnabled:r.turnstileEnabled==="1",wallpaperUrl:typeof r.wallpaperUrl=="string"?r.wallpaperUrl:""},o=Qo(r.maxFileSizeMb,!1),a=Qo(r.maxTotalStorageMb,!0),i=Ee(r.defaultExpireDays,0);return o!==void 0&&(n.maxSize=o),a!==void 0&&(n.maxTotalStorage=a),i>0&&(n.defaultExpireDays=i),await Cn(t.env,n),t.redirect(`/admin/settings?saved=1&_=${Date.now()}`,303)}),e.post("/admin/login",async t=>{let r=await t.req.parseBody(),n=await Hn(t,t.env,typeof r.password=="string"?r.password:"");if(n.success)return t.redirect(`/admin${ue()}`,303);t.header("Cache-Control","no-store");let o=await D(t.env).catch(()=>({wallpaperUrl:""}));return t.html(et(n.error,o.wallpaperUrl),n.status)}),e.on(["GET","POST"],"/admin/logout",async t=>(await qn(t,t.env),t.redirect(`/${ue()}`,303))),e.post("/admin/delete/:id",async t=>{if(!await ot(t,t.env))return t.redirect(`/admin${ue()}`,303);let r=Number(t.req.param("id"));if(Number.isInteger(r)){let n=await sn(t.env.DB,r);if(n){let o=!0;if(!n.isText){let a=P(t.env,n.storage);if(a){let i=[M(n.code)];n.hasThumb&&i.push(Q(n.code));try{await a.delete(i)}catch(s){console.error(JSON.stringify({event:"admin_delete_error",id:r,code:n.code,error:String(s)})),o=!1}}else console.error(JSON.stringify({event:"admin_delete_storage_unconfigured",id:r,code:n.code}))}o&&await mn(t.env.DB,r)}}return t.redirect(`/admin${ue()}`,303)}),e.post("/admin/cleanup",async t=>await ot(t,t.env)?(await gt(t.env),t.redirect(`/admin${ue()}`,303)):t.redirect(`/admin${ue()}`,303))}function Di(e){return e==="/api/text"||e.startsWith("/api/text/")||e.startsWith("/api/download/")||e==="/api/download"}var Y=new Pt;Y.use("*",async(e,t)=>{await t(),e.res=lt(e.res,{apiPath:e.req.path.startsWith("/api/"),env:e.env})});Y.onError((e,t)=>{console.error(JSON.stringify({event:"unhandled_error",method:t.req.method,path:t.req.path,error:String(e)}));let r=je(e,500);return t.req.path.startsWith("/api/")&&!Di(t.req.path)?lt(t.json({error:Se(e,g.internal)},r),{apiPath:!0,varyOrigin:!0,env:t.env}):lt(t.html(X(Se(e,g.operationFailed),"",""),r),{varyOrigin:!0,env:t.env})});Uo(Y);Bo(Y);Vo(Y);ea(Y);Y.all("/api/*",e=>e.json({error:"Not Found"},404));Y.all("*",async e=>{let t=await D(e.env).catch(()=>({wallpaperUrl:""}));return e.html(X("\u9875\u9762\u4E0D\u5B58\u5728","\u8BF7\u68C0\u67E5\u5730\u5740\u662F\u5426\u6B63\u786E",t.wallpaperUrl),404)});var ta=Y;var Pi="ea2143f29e816a521fc066bda417c798",Mi="64ed02dd-5ce9-4c8b-9ef3-005542ac6389",Ii=`https://api.cloudflare.com/client/v4/accounts/${Pi}/d1/database/${Mi}`,gr=class e{constructor(t,r,n){this.client=t;this.sql=r;this.params=n}client;sql;params;bind(...t){return new e(this.client,this.sql,t)}async exec(){let t=await this.client.request("/query",{sql:this.sql,params:this.params}),r=t[0];if(!r||r.success===!1)throw new Error(this.client.failure(t));return r}async all(){return{results:(await this.exec()).results??[]}}async first(){let{results:t}=await this.all();return t?.[0]??null}async run(){return{meta:(await this.exec()).meta??{}}}},xr=class{constructor(t){this.token=t}token;failure(t){return t?.errors?.map(o=>o.message).filter(Boolean).join("; ")||"D1 request failed"}async request(t,r){let n=await fetch(`${Ii}${t}`,{method:"POST",headers:{Authorization:`Bearer ${this.token}`,"Content-Type":"application/json"},body:JSON.stringify(r),signal:AbortSignal.timeout(15e3)}),o=await n.json().catch(()=>null);if(!n.ok||!o?.success)throw new Error(this.failure(o));return o.result}prepare(t){return new gr(this,t,[])}async batch(t){return t.length?(await this.request("/query/batch",{batch:t.map(n=>({sql:n.sql,params:n.params}))})).map(n=>{if(n.success===!1)throw new Error(this.failure(n));return{results:n.results,meta:n.meta}}):[]}};function ra(e){let t=e?.trim();if(!t)throw new Error("CF_API_TOKEN is not configured");return new xr(t)}var na=1800*1e3,Bi="maintenance_at",oa=0;function Ui(e,t){let r=new Headers(e.headers);r.delete("x-fcb-client-ip");let n=t.clientIp?.trim();return n&&r.set("x-fcb-client-ip",n),new Request(e,{headers:r})}function $i(e){let t=e.env??{};return{DB:ra(t.CF_API_TOKEN),ADMIN_PASSWORD:t.ADMIN_PASSWORD,TURNSTILE_SITE_KEY:t.TURNSTILE_SITE_KEY,TURNSTILE_SECRET:t.TURNSTILE_SECRET,S3_ENDPOINT:t.S3_ENDPOINT,S3_BUCKET:t.S3_BUCKET,S3_REGION:t.S3_REGION,S3_ACCESS_KEY_ID:t.S3_ACCESS_KEY_ID,S3_ACCESS_KEY_SECRET:t.S3_ACCESS_KEY_SECRET,CF_API_TOKEN:t.CF_API_TOKEN}}async function Oi(e){let t=Date.now();if(t-oa<na||(oa=t,!await rn(e.DB,Bi,na)))return;let r=await gt(e);console.log(JSON.stringify({event:"request_cleanup",...r}))}async function Tu(e){let t=$i(e),r=await ta.fetch(Ui(e.request,e),t),n=Oi(t).catch(o=>{console.error(JSON.stringify({event:"request_cleanup_error",error:String(o)}))});return typeof e.waitUntil=="function"?e.waitUntil(n):await n,r}export{Tu as onRequest};
