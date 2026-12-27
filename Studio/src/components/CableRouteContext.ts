import { createContext } from "react";
import type { Bounds } from "../network/portCableRoute";

export const CableObstacles = createContext<Array<Bounds & { id: string }>>([]);
