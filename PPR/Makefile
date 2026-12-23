MPICXX ?= mpicxx
PYTHON ?= python3
CXXFLAGS ?= -O2
TARGET := build/contrast_mpi

.PHONY: all clean test
all: $(TARGET)

$(TARGET): src/contrast_mpi.cpp
	mkdir -p build
	$(MPICXX) $(CPPFLAGS) -DOMPI_SKIP_MPICXX=1 $(CXXFLAGS) -std=c++17 -Wall -Wextra -Wpedantic -ffp-contract=off $< -o $@

test: $(TARGET)
	$(PYTHON) -m unittest discover -s tests -v

clean:
	rm -f $(TARGET)
