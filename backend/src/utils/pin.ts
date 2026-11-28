const ITERATIONS = 100000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) {
    throw new Error("Invalid hexadecimal value");
  }

  return new Uint8Array(hex.match(/.{2}/g)!.map((byte) => parseInt(byte, 16)));
}

async function derivePinHash(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const safeSalt = new Uint8Array(salt);

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: safeSalt.buffer as ArrayBuffer,
      iterations: ITERATIONS,
      hash: "SHA-256",
    },
    key,
    256,
  );

  return new Uint8Array(derivedBits);
}

export async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, salt);

  return `pbkdf2-sha256$${ITERATIONS}$${toHex(salt)}$${toHex(hash)}`;
}

export async function verifyPin(
  pin: string,
  storedHash: string,
): Promise<boolean> {
  try {
    const [algorithm, iterationsText, saltHex, hashHex] = storedHash.split("$");

    if (algorithm !== "pbkdf2-sha256") return false;

    const iterations = Number(iterationsText);

    if (!Number.isInteger(iterations) || iterations !== ITERATIONS) {
      return false;
    }

    const salt = fromHex(saltHex);
    const expectedHash = fromHex(hashHex);

    if (salt.length !== 16 || expectedHash.length !== 32) {
      return false;
    }

    const actualHash = await derivePinHash(pin, salt);

    if (actualHash.length !== expectedHash.length) return false;

    let difference = 0;

    for (let i = 0; i < actualHash.length; i++) {
      difference |= actualHash[i] ^ expectedHash[i];
    }

    return difference === 0;
  } catch {
    return false;
  }
}
