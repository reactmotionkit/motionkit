"use client"

import { useId } from "react"
import { VelvetField } from "@/components/effects/velvet-field"

const CSS = `
.vf-root{width:100cqw;height:100cqh;height:100cqh;color:oklch(0.96 0.02 85);
  font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.vf-page{position:relative;height:100%;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);
  grid-template-rows:auto 1fr auto;padding:clamp(20px,3.4cqw,48px) clamp(20px,5.5cqw,88px);box-sizing:border-box}
.vf-top{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;font-size:13px;
  letter-spacing:.02em}
.vf-mark{display:flex;align-items:center;gap:10px;font-weight:500}
.vf-mark i{display:block;width:10px;height:10px;border:1.5px solid currentColor;transform:rotate(45deg)}
.vf-top a{color:inherit;text-underline-offset:4px;text-decoration-thickness:1px}
.vf-hero{align-self:start;margin-top:clamp(28px,9cqh,104px)}
.vf-eyebrow{font-size:12px;letter-spacing:.16em;text-transform:uppercase;margin:0 0 18px;font-weight:500}
.vf-h1{font-family:"Iowan Old Style","Palatino Linotype",Palatino,"URW Palladio L","Book Antiqua",Georgia,serif;
  font-weight:400;font-size:clamp(58px,10.6cqw,176px);line-height:.88;letter-spacing:-.035em;margin:0;
  text-shadow:0 1px 1px oklch(0.2 0.07 340 / .35),0 6px 48px oklch(0.2 0.07 340 / .55)}
.vf-h1 em{font-style:italic;letter-spacing:-.045em}
.vf-lede{font-size:clamp(16px,1.25cqw,19px);line-height:1.5;margin:28px 0 0;max-width:30ch;
  text-shadow:0 1px 18px oklch(0.2 0.07 340 / .7)}
.vf-side{grid-row:2;grid-column:2;align-self:center;justify-self:end;width:min(380px,100%);
  margin-top:clamp(0px,8cqh,96px)}
.vf-form{display:grid;gap:26px}
.vf-form h2{font-size:12px;letter-spacing:.16em;text-transform:uppercase;font-weight:500;margin:0 0 4px;
  display:flex;justify-content:space-between}
.vf-form h2 span{letter-spacing:.04em;text-transform:none;font-weight:400}
.vf-field{display:grid;gap:6px}
.vf-field label{font-size:13px;letter-spacing:.02em}
.vf-field input{all:unset;box-sizing:border-box;width:100%;padding:10px 0 9px;font-size:17px;
  border-bottom:1px solid oklch(0.96 0.02 85 / .85);transition:border-color .2s, box-shadow .2s}
.vf-field input::placeholder{color:oklch(0.96 0.02 85 / .62)}
.vf-field input:focus-visible{box-shadow:0 1px 0 0 oklch(0.96 0.02 85)}
.vf-row{display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-top:-8px}
.vf-row a{color:inherit;text-underline-offset:4px;text-decoration-thickness:1px}
.vf-check{display:flex;gap:8px;align-items:center;cursor:pointer}
.vf-check input{appearance:none;width:14px;height:14px;margin:0;border:1px solid currentColor;border-radius:0;
  display:grid;place-items:center;cursor:pointer}
.vf-check input:checked::after{content:"";width:6px;height:6px;background:currentColor}
.vf-btn{all:unset;box-sizing:border-box;cursor:pointer;display:flex;justify-content:space-between;align-items:center;
  height:52px;padding:0 20px;background:oklch(0.96 0.02 85);color:oklch(0.27 0.11 12);font-size:15px;font-weight:600;
  letter-spacing:.01em;transition:transform .25s cubic-bezier(.2,.8,.2,1),background-color .2s}
.vf-btn svg{transition:transform .3s cubic-bezier(.2,.8,.2,1)}
.vf-btn:hover{background:oklch(0.99 0.012 85)}
.vf-btn:hover svg{transform:translateX(4px)}
.vf-btn:active{transform:translateY(1px)}
.vf-btn:focus-visible,.vf-top a:focus-visible,.vf-row a:focus-visible,.vf-check input:focus-visible,
.vf-foot a:focus-visible{outline:2px solid oklch(0.96 0.02 85);outline-offset:3px}
.vf-sso{font-size:13px;text-align:center;margin:0}
.vf-sso a{color:inherit;text-underline-offset:4px;text-decoration-thickness:1px}
.vf-foot{grid-column:1/-1;display:flex;justify-content:space-between;font-size:12px;letter-spacing:.02em;
  align-items:end}
.vf-foot nav{display:flex;gap:20px}
.vf-foot a{color:inherit;text-decoration:none}
.vf-foot a:hover{text-decoration:underline;text-underline-offset:4px}
@container (max-width:600px){
  .vf-root{height:auto;min-height:100cqh}
  .vf-page{grid-template-columns:1fr;grid-template-rows:auto auto 1fr auto;min-height:100cqh;gap:0}
  .vf-hero{margin-top:44px}
  .vf-side{grid-row:3;grid-column:1;justify-self:stretch;align-self:end;width:100%;margin:56px 0 40px}
  .vf-foot{flex-direction:column;align-items:flex-start;gap:10px}
  .vf-page{background:linear-gradient(to top,oklch(0.17 0.06 340 / .6),transparent 16%)}
  .vf-lede{text-shadow:0 1px 3px oklch(0.17 0.06 340 / .9),0 1px 18px oklch(0.17 0.06 340 / .9)}
  .vf-side{box-sizing:border-box;padding:22px 20px 20px;background:oklch(0.17 0.06 340 / .66);
    box-shadow:inset 0 0 0 1px oklch(0.96 0.02 85 / .14);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
}
@container (min-width:601px) and (max-height:520px){
  .vf-hero{margin-top:14px}
  .vf-eyebrow{margin-bottom:8px}
  .vf-lede{margin-top:12px;font-size:14px}
  .vf-side{margin-top:0}
  .vf-form{gap:10px}
  .vf-field{gap:2px}
  .vf-field input{padding:5px 0;font-size:14px}
  .vf-row{margin-top:0}
  .vf-btn{height:38px;font-size:13px}
}
@container (max-width:600px) and (max-height:520px){
  .vf-root{height:100cqh;min-height:0}
  .vf-page{min-height:0;height:100%;padding:14px 18px;grid-template-rows:auto auto 1fr}
  .vf-hero{margin-top:12px}
  .vf-eyebrow,.vf-lede,.vf-foot,.vf-sso,.vf-row{display:none}
  .vf-h1{font-size:44px}
  .vf-side{margin:12px 0 0;padding:12px 14px;align-self:start}
  .vf-form{gap:8px}
  .vf-field{gap:2px}
  .vf-field input{padding:5px 0;font-size:16px}
  .vf-btn{height:44px}
}
@media (prefers-reduced-motion:reduce){.vf-btn,.vf-btn svg{transition:none}}
`

export default function VelvetFieldDemo() {
  const id = useId()
  return (
    <VelvetField className="vf-root">
      <style>{CSS}</style>
      <div className="vf-page">
        <header className="vf-top">
          <span className="vf-mark">
            <i aria-hidden="true" />
            Workspace
          </span>
          <a href="#help">Help</a>
        </header>

        <section className="vf-hero" aria-labelledby={`${id}-h`}>
          <p className="vf-eyebrow">Sign in</p>
          <h2 className="vf-h1" id={`${id}-h`}>
            Welcome
            <br />
            <em>back.</em>
          </h2>
          <p className="vf-lede">Sign in to continue to your workspace.</p>
        </section>

        <div className="vf-side" data-velvet-flat>
          <form
            className="vf-form"
            onSubmit={(e) => {
              e.preventDefault()
            }}
            aria-label="Sign in"
          >
            <h2>
              Account <span>Step 1 of 1</span>
            </h2>
            <div className="vf-field">
              <label htmlFor={`${id}-email`}>Email</label>
              <input
                id={`${id}-email`}
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                required
              />
            </div>
            <div className="vf-field">
              <label htmlFor={`${id}-pw`}>Password</label>
              <input
                id={`${id}-pw`}
                type="password"
                autoComplete="current-password"
                placeholder="At least 12 characters"
                required
              />
            </div>
            <div className="vf-row">
              <label className="vf-check">
                <input type="checkbox" defaultChecked /> Keep me signed in
              </label>
              <a href="#reset">Forgot your password?</a>
            </div>
            <button className="vf-btn" type="submit">
              Sign in
              <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
                <path
                  d="M0 6h16M11 1l5 5-5 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </button>
            <p className="vf-sso">
              Your organisation uses single sign-on? <a href="#sso">Continue with SSO</a>
            </p>
          </form>
        </div>

        <footer className="vf-foot">
          <span>Sessions expire after 14 days of inactivity.</span>
          <nav aria-label="Legal">
            <a href="#privacy">Privacy</a>
            <a href="#terms">Terms</a>
            <a href="#status">System status</a>
          </nav>
        </footer>
      </div>
    </VelvetField>
  )
}
