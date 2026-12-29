package auth

import "testing"

func TestAPIKeysKeepTheirStoredForm(t *testing.T) {
	if got := HashAPIKey("abc"); got != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
		t.Fatalf("existing keys would stop working: %s", got)
	}
	key, hash, err := NewAPIKey()
	if err != nil || len(key) < 30 || hash != HashAPIKey(key) {
		t.Fatalf("key of length %d with hash %q: %v", len(key), hash, err)
	}
	if other, _, _ := NewAPIKey(); other == key {
		t.Fatal("two keys are the same")
	}
}
