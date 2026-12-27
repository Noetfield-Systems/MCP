"""Independent Secure Access v1 receipt verification for Python runtimes.

Dependencies: cryptography and rfc8785. Trust the pinned key ID from the
workload's operator configuration. The key supplied by the broker is data.
"""

from base64 import b64decode
from hashlib import sha256
import json
import re
import sys

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.serialization import load_der_public_key
import rfc8785


def _decode(value, length):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", value):
        raise ValueError("Invalid base64url")
    raw = b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
    if len(raw) != length:
        raise ValueError("Unexpected encoded length")
    return raw


def _digest(value):
    return sha256(rfc8785.dumps(value)).hexdigest()


def verify_receipt(envelope, public_key, pinned_key_id, expected_binding, arguments):
    """Return the signed observation after verifying its key and exact binding."""
    der = _decode(public_key["public_key"], 44)
    if sha256(der).hexdigest() != pinned_key_id:
        raise ValueError("Untrusted receipt key")
    if envelope["key_id"] != pinned_key_id or public_key["key_id"] != pinned_key_id:
        raise ValueError("Receipt key mismatch")
    verifier = load_der_public_key(der)
    if not isinstance(verifier, Ed25519PublicKey):
        raise ValueError("Unexpected receipt algorithm")
    receipt = envelope["receipt"]
    verifier.verify(_decode(envelope["signature"], 64), rfc8785.dumps(receipt))
    if receipt["version"] != "foundry.secure-access.receipt.v1":
        raise ValueError("Unsupported receipt version")
    binding = {**expected_binding, "arguments_sha256": _digest(arguments)}
    if receipt["binding_sha256"] != _digest(binding) or receipt["binding"] != binding:
        raise ValueError("Invalid receipt binding")
    if receipt["state"] not in {"provider_success", "provider_error", "denied", "outcome_unknown"}:
        raise ValueError("Invalid receipt state")
    observation = "authenticated_mcp_response" if receipt["state"] in {
        "provider_success", "provider_error"
    } else "no_provider_result"
    if receipt["verification"] != observation:
        raise ValueError("Invalid observation")
    return receipt


if __name__ == "__main__":
    try:
        result = verify_receipt(**json.load(sys.stdin))
        print(json.dumps({"verified": True, "audit_id": result["audit_id"], "state": result["state"]}))
    except Exception:
        print(json.dumps({"verified": False}))
        sys.exit(1)
