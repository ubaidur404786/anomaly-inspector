/** The popup "How to connect". This website has no server, so it says honestly what works here. */
import { useEffect, useRef } from "react";

export function ConnectPopup({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  const close = () => box.current?.close();
  return (
    <dialog ref={box} className="popup" aria-labelledby="popup-title" onClose={onClose} onClick={(e) => { if (e.target === box.current) close(); }}>
      <div>
        <h2 id="popup-title">How to connect a sensor</h2>
        <p>Not on this website. It has no server, so nothing can send readings to it. You see a replay instead.</p>
        <p>Our full system runs on a computer beside the machine and reads a sensor in real time. We tried it with a laptop and with a small ESP32-S3 board on a USB cable.</p>
        <p>With data from your own machine you can start here: save it as a CSV file and check it.</p>
        <p className="row"><a className="button go" href="#/own" onClick={close}>Check my own file</a><button type="button" className="button plain" onClick={close}>Close</button></p>
      </div>
    </dialog>
  );
}
