import type { Crop } from "../lib/types";

export default function CropArt({ crop }: { crop: Crop }) {
  return (
    <svg aria-hidden="true" className="mx-auto mb-2" width="84" height="84" viewBox="0 0 84 84">
      <circle cx="42" cy="42" r="41" fill="#fff5d9" />
      {crop === "potato" ? (
        <g fill="#c67d3d">
          <ellipse cx="51" cy="37" rx="21" ry="16" transform="rotate(38 51 37)" />
          <ellipse cx="34" cy="51" rx="24" ry="15" fill="#ecae56" transform="rotate(-25 34 51)" />
          <path d="M21 52l4 2m12-9 3 1m1 11 3-2m6-30 4 2m6 13 3-2" stroke="#975e31" strokeWidth="3" />
        </g>
      ) : (
        <g>
          <path d="M33 76Q47 40 44 14M40 52Q18 53 16 35Q36 38 40 52M38 62Q49 37 68 47Q55 63 38 62" fill="#68a346" stroke="#357246" strokeWidth="2" />
          {crop === "mustard" && [[28,29],[44,18],[57,31]].map(([x,y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              {[0,90,180,270].map(a => <ellipse key={a} cy="-6" rx="5" ry="6" fill="#ffc52b" transform={`rotate(${a})`} />)}
              <circle r="4" fill="#b86515" />
            </g>
          ))}
          {crop === "wheat" && [0,1,2,3,4].map(i => (
            <path key={i} transform={`translate(0 ${i * 7})`} fill="#e69b29" stroke="#b76b17" d="M44 23Q32 21 34 10Q44 15 44 23Q55 20 54 10Q44 13 44 23" />
          ))}
          {crop === "chickpea" && [0,1].map(i => (
            <g key={i} transform={`translate(${i*17} ${i*9}) rotate(26 35 28)`}>
              <ellipse cx="35" cy="28" rx="12" ry="17" fill="#85b43d" />
              <circle cx="35" cy="31" r="8" fill="#d6e784" />
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}
