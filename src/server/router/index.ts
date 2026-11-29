// src/server/router/index.ts
import { createRouter } from "./context";
import superjson from "superjson";

import { exampleRouter } from "./example";
import { galleryRouter } from "./gallery";
import { emailRouter } from "./email";
import { adminRouter } from "./admin";
import { manageRouter } from "./manage";

export const appRouter = createRouter()
  .transformer(superjson)
  .merge("example.", exampleRouter)
  .merge("gallery.", galleryRouter)
  .merge("admin.", adminRouter)
  .merge("manage.", manageRouter)
  .merge("email.", emailRouter);

// export type definition of API
export type AppRouter = typeof appRouter;
