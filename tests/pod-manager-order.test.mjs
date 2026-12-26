// The POD manager's order after a row is dragged (src/ui/pod-manager.js `movedKeys`).
import test from "node:test";
import assert from "node:assert/strict";
import { movedKeys } from "../src/ui/pod-manager.js";

test("a dragged archive goes to the space it is dropped in", () => {
  const keys = ["a", "b", "c", "d"];
  assert.deepEqual(movedKeys(keys, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(movedKeys(keys, 0, 4), ["b", "c", "d", "a"]);
  assert.deepEqual(movedKeys(keys, 1, 3), ["a", "c", "b", "d"]);
  assert.equal(movedKeys(keys, 1, 1), null);
  assert.equal(movedKeys(keys, 1, 2), null);
});

test("the free pack's archives stay first", () => {
  const keys = ["free", "free2", "b", "c"];
  assert.deepEqual(movedKeys(keys, 3, 0, 2), ["free", "free2", "c", "b"]);
  assert.equal(movedKeys(keys, 2, 0, 2), null);
  assert.equal(movedKeys(keys, 0, 3, 2), null);
});
