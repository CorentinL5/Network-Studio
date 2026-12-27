import { planCableRoutes, type CableObstacle, type CableRouteRequest } from "./cableRoutePlanner";

self.onmessage = (event: MessageEvent<{requests:CableRouteRequest[];obstacles:CableObstacle[]}>) => {
  const { requests, obstacles } = event.data;
  self.postMessage(planCableRoutes(requests,obstacles));
};
