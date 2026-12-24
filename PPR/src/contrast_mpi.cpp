#include <cctype>
#include <cstdint>
#include <exception>
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

struct Image {
    int width = 0;
    int height = 0;
    std::vector<std::uint8_t> pixels;  // interleaved RGB, row by row
};

// Reads a positive header number, skipping whitespace and '#' comments.
int readHeaderValue(std::istream& in, const std::string& path, const std::string& name) {
    while ((in >> std::ws) && in.peek() == '#') {
        in.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
    }
    int value = 0;
    if (!(in >> value) || value <= 0) {
        throw std::runtime_error("invalid PPM " + name + ": " + path);
    }
    return value;
}

Image readPpm(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) {
        throw std::runtime_error("cannot open input file: " + path);
    }

    char magic[2] = {};
    if (!in.read(magic, 2) || magic[0] != 'P' || magic[1] != '6') {
        throw std::runtime_error("not a P6 PPM file: " + path);
    }

    Image image;
    image.width = readHeaderValue(in, path, "width");
    image.height = readHeaderValue(in, path, "height");
    if (readHeaderValue(in, path, "maximum value") != 255) {
        throw std::runtime_error("only 8-bit PPM (maximum value 255) is supported: " + path);
    }
    // Exactly one whitespace byte separates the header from the pixel data.
    if (!std::isspace(in.get())) {
        throw std::runtime_error("invalid PPM header: " + path);
    }

    // Check the file size first so a bad header cannot cause a huge allocation.
    const std::streamoff start = in.tellg();
    in.seekg(0, std::ios::end);
    const std::streamoff available = in.tellg() - std::streampos(start);
    in.seekg(start);
    const std::uint64_t size = std::uint64_t{3} * image.width * image.height;
    if (!in || static_cast<std::uint64_t>(available) < size) {
        throw std::runtime_error("incomplete PPM pixel data: " + path);
    }

    image.pixels.resize(size);
    if (!in.read(reinterpret_cast<char*>(image.pixels.data()), size)) {
        throw std::runtime_error("cannot read PPM pixel data: " + path);
    }
    return image;
}

void writePpm(const std::string& path, const Image& image) {
    std::ofstream out(path, std::ios::binary);
    if (!out) {
        throw std::runtime_error("cannot open output file: " + path);
    }
    out << "P6\n" << image.width << ' ' << image.height << "\n255\n";
    out.write(reinterpret_cast<const char*>(image.pixels.data()), image.pixels.size());
    out.close();
    if (!out) {
        throw std::runtime_error("cannot write output file: " + path);
    }
}

int main(int argc, char* argv[]) {
    if (argc != 3) {
        std::cerr << "Usage: " << argv[0] << " <input.ppm> <output.ppm>\n";
        return 1;
    }
    try {
        writePpm(argv[2], readPpm(argv[1]));
    } catch (const std::exception& error) {
        std::cerr << "Error: " << error.what() << '\n';
        return 1;
    }
    return 0;
}
