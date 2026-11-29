import botWorker from "../bot-worker/index.mjs";
import { createProductWorker } from "./index.mjs";

export default createProductWorker(botWorker);
