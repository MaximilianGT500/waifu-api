package server

import (
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

// A screen is a cover-fit constraint, not a request to transform the asset.
type screenFit struct{ width, height, maxCrop int }

var screenPattern = regexp.MustCompile(`^([1-9][0-9]{0,4})[xX]([1-9][0-9]{0,4})$`)

func parseScreen(r *http.Request) (*screenFit, error) {
	sizes, crops := queryAll(r, "screen"), queryAll(r, "maxCrop")
	if len(sizes) == 0 && len(crops) == 0 {
		return nil, nil
	}
	if len(sizes) != 1 {
		return nil, errFieldValidation("screen", "Provide exactly one screen size, e.g. 1920x1080.")
	}
	m := screenPattern.FindStringSubmatch(strings.TrimSpace(sizes[0]))
	if m == nil {
		return nil, errFieldValidation("screen", "Use WIDTHxHEIGHT in pixels, e.g. 1920x1080.")
	}
	w, _ := strconv.Atoi(m[1])
	h, _ := strconv.Atoi(m[2])
	if w > 16384 || h > 16384 {
		return nil, errFieldValidation("screen", "Screen dimensions must be between 1 and 16384 pixels.")
	}
	if len(crops) > 1 || (len(crops) == 1 && strings.TrimSpace(crops[0]) == "") {
		return nil, errFieldValidation("maxCrop", "Provide one whole percentage between 0 and 100.")
	}
	loss, err := intParam(r, "maxCrop", 35, 0, 100)
	if err != nil {
		return nil, err
	}
	return &screenFit{w, h, loss}, nil
}

func (s *screenFit) key() string {
	if s == nil {
		return ""
	}
	return fmt.Sprintf("%dx%d:%d", s.width, s.height, s.maxCrop)
}

func (s *screenFit) condition(a *sqlArgs) string {
	w, h := a.add(s.width), a.add(s.height)
	size := `i."Width" >= ` + w + `::integer AND i."Height" >= ` + h + `::integer`
	if s.maxCrop == 100 {
		return size
	}
	// Fraction kept is min(W*h,H*w)/max(W*h,H*w). Cross multiply to
	// handle inclusive boundaries exactly; promote before multiplying.
	x, y := `i."Width"::bigint * `+h+`::integer`, `i."Height"::bigint * `+w+`::integer`
	return size + ` AND LEAST(` + x + `, ` + y + `) * 100 >= GREATEST(` + x + `, ` + y + `) * ` + a.add(100-s.maxCrop) + `::integer`
}
