package db

import (
	"math"
	"testing"
)

func TestPoolSizeStaysInRange(t *testing.T) {
	for in, want := range map[int]int32{
		-5: 0, 0: 0, 20: 20, math.MaxInt32: math.MaxInt32, math.MaxInt32 + 1: math.MaxInt32, math.MaxInt: math.MaxInt32,
	} {
		if got := poolSize(in); got != want {
			t.Errorf("poolSize(%d) = %d, want %d", in, got, want)
		}
	}
}
