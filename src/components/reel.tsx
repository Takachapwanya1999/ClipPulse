"use client";

import { useRef, useState } from "react";

export function Guide() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className="guide" onClick={() => dialog.current?.showModal()}>How it works <span aria-hidden>↗</span></button>
    <dialog ref={dialog} aria-labelledby="guide-title" className="auth-card">
      <p className="eyebrow">ClipPulse guide</p>
      <h2 id="guide-title">From source to short</h2>
      <p className="muted">Each participant needs a beta invitation. Campaign codes work after you sign in.</p>
      <ol className="stack">
        <li><b>01 · Start a campaign</b>Creators add a source link, guidelines, a budget and a rate per 1,000 verified views.</li>
        <li><b>02 · Share the invite code</b>Activate the campaign and send its code to the clippers you want to work with.</li>
        <li><b>03 · Submit a clip</b>Clippers join with the code, edit and publish a short video, then submit its link.</li>
        <li><b>04 · Verify and track</b>Creators verify views and approve earnings. Payments happen outside ClipPulse and are marked paid here.</li>
      </ol>
      <form method="dialog"><button className="button button-primary full-width">Got it</button></form>
    </dialog>
  </>;
}

const clips = ["Podcast", "Skateboarding", "Live music"];
export function Reel() {
  const [active, setActive] = useState(1);
  return <div className="reel" role="group" aria-label="Sample clip previews">
    {clips.map((clip, index) => (
      <button key={clip} type="button" aria-pressed={active === index}
        aria-label={clip + " preview"} onClick={() => setActive(index)}
        className={"shot shot-" + index + " position-" + ((index - active + 4) % 3)}>
        <span aria-hidden="true">▶ &nbsp;00:{[24,15,32][index]}</span>
      </button>
    ))}
    <div className="track" aria-hidden="true">
      <div className="ticks"/>
      <div className="frames">{[0,1,2].map(i =>
        <div className={active === i ? "selected" : ""} key={i}>
          {[0,1,2,3].map(k => <i className={"shot-" + i} key={k}/>)}
        </div>)}</div>
      <svg viewBox="0 0 480 28" width="100%">
        {Array.from({length:120}, (_, i) => {
          const h = 2 + Math.round(11 * Math.abs(Math.sin(i * 32) * Math.cos(i * .21)));
          return <path key={i} d={`M${i*4+2} ${14-h}v${2*h}`} strokeWidth="2.6"
            stroke={Math.floor(i/40) === active ? "var(--lime)" : "#666774"}/>;
        })}
      </svg>
      <div className="needle" style={{left: (active+.5)*100/3 + "%"}}/>
    </div>
  </div>;
}
