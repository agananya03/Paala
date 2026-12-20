"use client";

import { useEffect, useState } from "react";

function period() {
  const h = new Date(Date.now() + 330 * 60000).getUTCHours();
  return h < 6 || h >= 19 ? "night" : h >= 16 || h < 9 ? "gold" : "day";
}

export default function FarmScene() {
  const [themeDark, setThemeDark] = useState(false);
  const [phase, setPhase] = useState("day");
  useEffect(() => {
    const sync = () => setThemeDark(document.documentElement.dataset.theme === "dark");
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    sync();
    const update = () => setPhase(period());
    update();
    const timer = setInterval(update, 60000);
    return () => { clearInterval(timer); observer.disconnect(); };
  }, []);
  const dark = themeDark || phase === "night";
  return (
    <svg className={`farm-scene ${phase}`} viewBox="0 0 840 460" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor={dark ? "#113656" : phase === "gold" ? "#f2ab76" : "#8fced2"} />
          <stop offset=".63" stopColor={dark ? "#7ca7ab" : "#fff1ba"} />
        </linearGradient>
        <linearGradient id="fields" x2="0" y2="1">
          <stop stopColor="#b7c757" /><stop offset="1" stopColor="#43815a" />
        </linearGradient>
        <g id="poplar">
          <path d="M-2 2L0-82 3 2" fill="#244739" />
          <path d="M0-112Q-27-8 0-17Q25-14 0-112" fill="#225c4d" />
          <path d="M0-112Q-20-26 -3-23Z" fill="#639452" />
        </g>
        <g id="mustard">
          <path d="M0 0Q-1-52 14-90M3-36L-9-61M7-65L27-80" fill="none" stroke="#98b352" strokeWidth="2" />
          <path d="M2-17Q-19-20-24-40Q1-32 2-17M5-40Q7-61 31-59Q23-43 5-40" fill="#74a54c" />
          {[[13,-88],[20,-95],[9,-98],[27,-81],[-8,-62],[-15,-67]].map(([x,y]) =>
            <circle key={x} cx={x} cy={y} r="5" fill="#ffcf42" />)}
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0H840V460H0z" />
      <circle cx="606" cy="120" r="79" fill="#fff8cf" opacity=".18" />
      <circle cx="606" cy="120" r="54" fill={dark ? "#eefaff" : "#fffae0"} />
      {dark && Array.from({ length: 49 }, (_, i) => <circle key={i} cx={i*137%834} cy={i*i*7%154} r="1.4" fill="white" />)}
      <g className="drift" fill="#fff9e4" opacity={dark ? .18 : .74}>
        <path d="M280 112q20-18 58-17q19-43 65-9q34-8 54 17l60 9zM623 153q43-13 65-11q23-34 61-10q19-9 45 11l46 10z"/>
      </g>
      <path d="M447 62q10-2 17 7q4-9 16-11m14 29q8-1 12 5q5-7 13-8m-97 8q6-1 10 4q2-6 9-7" stroke="#264e45" strokeWidth="3" fill="none" strokeLinecap="round" />
      <g style={{ filter: dark ? "brightness(.63) hue-rotate(40deg)" : undefined }}>
        <path fill="#91b4a1" d="M0 245Q190 86 391 207Q456 166 550 201Q674 142 840 202V460H0Z"/>
        <path fill="#5f9376" d="M0 206Q184 149 435 244Q533 175 693 224L840 178V460H0Z"/>
        <path fill="#39765b" d="M0 240Q300 167 538 266Q714 181 840 217V460H0Z"/>
        <path fill="#f6c959" d="M0 219Q376 204 840 276V460H0Z"/>
        <path fill="url(#fields)" d="M0 363Q290 236 840 240V460H0Z"/>
        {[0,1,2,3,4,5].map(i => <path key={i} d={`M750 243Q${480+i*42} ${251+i*9} ${-90+i*136} 460h64Q${500+i*42} ${251+i*9} 750 243`} fill="#f3d85f" />)}
        <use href="#poplar" transform="translate(705 245) scale(.82)" />
        <use href="#poplar" transform="translate(724 245) scale(1.1)" />
        <use href="#poplar" transform="translate(588 248) scale(.68)" />
        <path fill="#ffeecc" d="M606 247v-37l20-20 21 21v36z"/>
        <path fill="#e09b63" d="M647 211h50v36h-50z"/>
        <path fill="#ac4833" d="M597 215l28-30h52l28 30h-59l-21-22-20 22z"/>
        <path fill="#324d3c" d="M619 247v-23h13v23m26-23h11v12h-11m18-12h11v12h-11"/>
        <path fill="#267154" d="M0 460Q350 289 840 282V460Z"/>
        <path fill="#93ae48" d="M166 460Q573 296 840 295V460Z"/>
        <path fill="#edb840" d="M215 460Q582 323 840 304V460Z"/>
        <path fill="#255d45" d="M331 460Q642 350 840 338V460Z"/>
        <path fill="#113f37" d="M0 366Q391 473 840 377V460H0Z"/>
        {Array.from({length: 32}, (_, i) => <use key={i} href="#mustard" transform={`translate(${i*27} ${482-i*1.4}) rotate(${i*17%42-22}) scale(${.5+i*7%10/12})`} />)}
      </g>
    </svg>
  );
}
