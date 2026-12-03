function base64UrlToUint8Array(base64url) {
    let str = String(base64url || '').replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4 !== 0) {
        str += '=';
    }
    const raw = atob(str);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
        bytes[i] = raw.charCodeAt(i);
    }
    return bytes;
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

export function isPasskeySupported() {
    return typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined' && Boolean(navigator.credentials);
}

export async function registerPasskey(name) {
    if (!isPasskeySupported()) {
        throw new Error('Passkeys are not supported in this browser or context.');
    }

    const optRes = await fetch('/api/profile/passkeys/register-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
    });
    const options = await optRes.json();
    if (!optRes.ok) {
        throw new Error(options.error || 'Could not start passkey registration.');
    }

    const pk = { ...options.publicKey };
    pk.challenge = base64UrlToUint8Array(pk.challenge);
    pk.user = {
        ...pk.user,
        id: base64UrlToUint8Array(pk.user.id),
    };
    if (Array.isArray(pk.excludeCredentials)) {
        pk.excludeCredentials = pk.excludeCredentials.map((cred) => ({
            ...cred,
            id: base64UrlToUint8Array(cred.id),
        }));
    }

    const credential = await navigator.credentials.create({ publicKey: pk });
    if (!credential) {
        throw new Error('Passkey creation was cancelled.');
    }

    const transports = typeof credential.response.getTransports === 'function'
        ? credential.response.getTransports()
        : [];

    const verifyRes = await fetch('/api/profile/passkeys/register-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: name || 'My Passkey',
            clientDataJSON: arrayBufferToBase64(credential.response.clientDataJSON),
            attestationObject: arrayBufferToBase64(credential.response.attestationObject),
            transports,
        }),
    });
    const verifyData = await verifyRes.json();
    if (!verifyRes.ok) {
        throw new Error(verifyData.error || 'Passkey verification failed.');
    }

    return verifyData;
}

export async function loginWithPasskey(scope = 'admin', email = '') {
    if (!isPasskeySupported()) {
        throw new Error('Passkeys are not supported in this browser or context.');
    }

    const optRes = await fetch('/api/auth/passkey/login-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, email }),
    });
    const optData = await optRes.json();
    if (!optRes.ok) {
        throw new Error(optData.error || 'No passkeys available for this account.');
    }

    const pk = { ...optData.options.publicKey };
    pk.challenge = base64UrlToUint8Array(pk.challenge);
    if (Array.isArray(pk.allowCredentials)) {
        pk.allowCredentials = pk.allowCredentials.map((cred) => ({
            ...cred,
            id: base64UrlToUint8Array(cred.id),
        }));
    }

    const assertion = await navigator.credentials.get({ publicKey: pk });
    if (!assertion) {
        throw new Error('Passkey sign-in was cancelled.');
    }

    const verifyRes = await fetch('/api/auth/passkey/login-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            challengeToken: optData.challengeToken,
            rawId: arrayBufferToBase64(assertion.rawId),
            clientDataJSON: arrayBufferToBase64(assertion.response.clientDataJSON),
            authenticatorData: arrayBufferToBase64(assertion.response.authenticatorData),
            signature: arrayBufferToBase64(assertion.response.signature),
        }),
    });
    const verifyData = await verifyRes.json();
    if (!verifyRes.ok) {
        throw new Error(verifyData.error || 'Passkey sign-in failed.');
    }

    return verifyData;
}
