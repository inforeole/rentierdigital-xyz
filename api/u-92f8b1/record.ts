import { relay } from "../../src/lib/umami-relay.js";

export const POST = (request: Request): Promise<Response> => relay("record", request);
