import tabIcon from './tab-icon.txt?raw';
import sounds from './voices.txt?raw';
import art from './banner.txt?raw';
import upload from './upload.mjs?raw';
import channelDesk from './channel.mjs?raw';
import {serve,html,studioOrigin} from './server.mjs';
import panel from './panel.html?raw';
import logic from './creative.mjs?raw';
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const path = new URL(request.url).pathname;
    const assets={sounds,art,upload:upload+"\n;"+channelDesk,tabIcon,host:studioOrigin,pluginId:(env as {FRAMELAB_PLUGIN_ID?:string}).FRAMELAB_PLUGIN_ID,clientId:(env as {YOUTUBE_CLIENT_ID?:string}).YOUTUBE_CLIENT_ID};
    if (path === '/mcp' || path === '/mcp/' || path==='/actions') return serve(request,env.DB,panel,logic,assets);
    if(path === '/' || path === '/brief') return new Response(html(panel,logic,true,assets), {headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin','X-Frame-Options':'DENY','Cross-Origin-Opener-Policy':'same-origin-allow-popups'}});
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
