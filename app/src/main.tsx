import "@fontsource-variable/atkinson-hyperlegible-next";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./styles/shell.css";
import "./styles/welcome.css";
import "./styles/machine.css";
import "./styles/flowmap.css";
import "./styles/tour.css";

createRoot(document.getElementById("root")!).render(<App />);
