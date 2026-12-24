CXX = mpicxx
CXXFLAGS = -std=c++17 -O2 -Wall -Wextra -pedantic

build/contrast_mpi: src/contrast_mpi.cpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@

.PHONY: clean
clean:
	rm -rf build
