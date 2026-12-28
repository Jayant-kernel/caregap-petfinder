// Original portraits drawn from SVG primitives. No external images or fonts.
function portrait(kind,full=false) {
  const cat=kind!=='dog', dark=kind==='bean'
  const ink='#2e2824', fur=dark?'#45434b':cat?'#ef9751':'#bf7040', cream='#fff6df'
  const sky=dark?'#dedaf4':cat?'#bcded2':'#f6d7a1'
  const stripe=dark?'#2d2e36':'#c66734'
  const leaf=dark?'#8277a1':cat?'#5b9b81':'#b2884d'
  const flower=(x,y,r)=>`<g transform="translate(${x} ${y}) scale(${r})">
    ${Array.from({length:7},(_,i)=>`<ellipse cy="-10" rx="5.6" ry="8.8" transform="rotate(${i*360/7})" fill="#fff9df"/>`).join('')}
    <circle r="6.5" fill="#ffb43c"/></g>`
  const arm=(s)=>`<g transform="scale(${s} 1)">
    <path d="M30 226Q51 280 39 313" fill="none" stroke="${stripe}" stroke-width="4"/>
    <ellipse cx="57" cy="317" rx="35" ry="17" fill="${cream}"/>
    <path d="M42 319l-2 10m15-9-1 12" stroke="#c59c77" stroke-width="2.4"/>
  </g>`
  const eye=(s)=>`<g transform="scale(${s} 1)">
    <ellipse cx="59" cy="165" rx="13.7" ry="17" fill="${ink}"/><circle cx="55" cy="159" r="4.6" fill="white"/>
    <ellipse cx="78" cy="190" rx="16" ry="7" fill="#ef8266" opacity=".77"/>
    ${cat?`<path d="M89 185l47-9m-46 19 49 6m-52 4 36 14" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`:`<path d="M46 133q11-9 23-2" stroke="${cream}" fill="none" stroke-linecap="round" stroke-width="8"/>`}
  </g>`
  return `<svg aria-hidden="true" viewBox="${full?'0 0 620 355':'186 39 248 248'}" preserveAspectRatio="xMidYMid slice">
  <rect width="620" height="355" fill="${sky}"/>
  <circle cx="306" cy="185" r="154" fill="#ffefb6"/>
  <path fill="#ffffff" opacity=".66" d="M-10 131q8-29 40-22 20-50 65-19 29-5 38 24 26-4 30 17zm460-49q5-27 30-22 19-39 54-9 21-5 29 15 29-5 35 16z"/>
  <path fill="${leaf}" opacity=".55" d="M0 246Q122 179 250 252T620 199V355H0"/>
  <path d="M0 289Q250 239 620 300V355H0" fill="${leaf}"/>
  <g transform="translate(310 0)">
  <path fill="none" stroke="${fur}" stroke-width="44" stroke-linecap="round" d="M64 316Q168 339 165 252T206 176"/>
  <path fill="none" stroke="${stripe}" stroke-width="17" d="M144 252L187 252M146 225L190 228"/>
  <path fill="${fur}" d="M-98 321Q-93 170 0 176Q93 170 98 321Z"/>
  <ellipse cy="261" rx="50" ry="64" fill="${cream}"/>
  <path d="M-72 214Q0 250 72 214L0 281Z" fill="#196250"/>
  <circle cy="253" r="10" fill="#ffd363"/>
  <g transform="rotate(-5 0 161)">
  ${cat?`<path fill="${fur}" d="M-107 159Q-112 78-90 43Q-82 29-36 82Q-3 74 36 82Q81 29 90 43Q110 70 107 159Z"/>
  <path fill="#f8b19c" d="M-97 123Q-98 75-86 59L-53 94ZM97 123Q98 75 86 59L53 94Z"/>`:`<path d="M-80 95Q-161 90-141 191Q-110 225-71 146M80 95Q161 90 141 191Q110 225 71 146" fill="#683c2a"/>`}
  <path fill="${fur}" d="M-109 175Q-109 77 0 77T109 175Q111 238 0 238T-109 175"/>
  ${cat?`<path fill="${stripe}" d="M-40 83q11 57 20-4L-40 83M-10 77Q0 157 10 77ZM20 79q9 61 20 4ZM-106 147q55 7-3 14M106 147q-55 7 3 14"/>`:''}
  <path fill="${cream}" d="M-83 219C-65 187-29 189-23 161Q0 ${dark?14:92} 23 161C29 189 65 187 83 219Q0 264-83 219"/>
  ${eye(-1)}${eye(1)}
  ${cat?'':'<path d="M-15 207Q0 255 15 207" fill="#e58075"/>'}
  <path fill="${cat?'#844238':ink}" d="M-12 181Q0 177 12 181Q15 187 0 194Q-15 187-12 181"/>
  <path d="M0 192v7q-9 13-21 3m21-3q9 13 21 3" fill="none" stroke="${ink}" stroke-width="3.7" stroke-linecap="round"/>
  </g>${arm(-1)}${arm(1)}</g>
  ${[-1,1].map(s=>`<g transform="translate(310 0) scale(${s} 1)"><path fill="#296859" d="M219 355Q128 332 122 266Q184 266 225 334Q157 226 243 192Q259 241 238 311Q280 182 348 196L343 355Z"/>
  <path d="M241 351Q270 286 321 267M214 356Q192 309 158 296" fill="none" stroke="#95b387" stroke-width="4"/>${flower(209,302,1.1)}${flower(272,249,.82)}${flower(145,341,.75)}</g>`).join('')}
  <path fill="#fff9e5" d="M153 88q2 20 17 22-15 2-17 22-3-20-18-22 15-2 18-22M470 111q1 13 12 15-10 2-12 15-3-14-12-15 10-1 12-15"/>
  </svg>`
}