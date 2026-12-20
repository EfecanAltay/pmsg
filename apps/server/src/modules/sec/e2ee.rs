use base64::{engine::general_purpose::STANDARD, Engine};
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};

pub const DEFAULT_E2EE_ALGORITHM: &str = "ECDH-P256-AES256-GCM";
const MAX_CIPHERTEXT_B64_LEN: usize = 16_384;

/// Validates an incoming client public key (SPKI/JWK base64) and returns its SHA-256 fingerprint.
pub fn validate_public_key(public_key: &str) -> AppResult<String> {
    let trimmed = public_key.trim();
    if trimmed.len() < 32 || trimmed.len() > 2048 {
        return Err(AppError::BadRequest(
            "Geçersiz E2EE açık anahtar uzunluğu.".into(),
        ));
    }
    let decoded = STANDARD
        .decode(trimmed)
        .map_err(|_| AppError::BadRequest("E2EE açık anahtar geçerli base64 olmalıdır.".into()))?;
    if decoded.len() < 32 {
        return Err(AppError::BadRequest(
            "E2EE açık anahtar çok kısa.".into(),
        ));
    }
    let digest = Sha256::digest(&decoded);
    Ok(hex::encode(digest))
}

/// Validates an encrypted message envelope without inspecting or decrypting content.
pub fn validate_encrypted_envelope(
    ciphertext: &str,
    iv: &str,
    algorithm: &str,
) -> AppResult<()> {
    if algorithm != DEFAULT_E2EE_ALGORITHM {
        return Err(AppError::BadRequest(format!(
            "Desteklenmeyen şifreleme algoritması: {algorithm}"
        )));
    }
    if ciphertext.is_empty() || ciphertext.len() > MAX_CIPHERTEXT_B64_LEN {
        return Err(AppError::BadRequest(
            "Şifreli mesaj boyutu geçersiz.".into(),
        ));
    }
    STANDARD
        .decode(ciphertext)
        .map_err(|_| AppError::BadRequest("Ciphertext geçerli base64 olmalıdır.".into()))?;

    let iv_bytes = STANDARD
        .decode(iv)
        .map_err(|_| AppError::BadRequest("IV geçerli base64 olmalıdır.".into()))?;
    // AES-GCM standard 96-bit (12-byte) IV
    if iv_bytes.len() != 12 {
        return Err(AppError::BadRequest(
            "AES-GCM IV uzunluğu 12 bayt olmalıdır.".into(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_public_key_and_computes_fingerprint() {
        let key_b64 = STANDARD.encode([7u8; 65]);
        let fp = validate_public_key(&key_b64).expect("valid key");
        assert_eq!(fp.len(), 64);
    }

    #[test]
    fn validates_aes_gcm_envelope() {
        let ct = STANDARD.encode(b"encrypted-payload-bytes");
        let iv = STANDARD.encode([1u8; 12]);
        assert!(validate_encrypted_envelope(&ct, &iv, DEFAULT_E2EE_ALGORITHM).is_ok());

        let bad_iv = STANDARD.encode([1u8; 8]);
        assert!(validate_encrypted_envelope(&ct, &bad_iv, DEFAULT_E2EE_ALGORITHM).is_err());
    }
}
