// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { config } from "zod";

// zod probes `new Function("")` while building a schema; under our CSP that raises a violation report.
config({ jitless: true });

// `export *`, not `export { z }`: Turbopack cannot tree-shake a re-exported namespace and would bundle all of zod.
export * from "zod";
