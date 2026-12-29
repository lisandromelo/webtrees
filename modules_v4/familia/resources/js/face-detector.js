'use strict';

(() => {
    let library;
    const loaded = new Map();
    const vectors = new Map();
    const models = async (config, names) => {
        library ??= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = config.dataset.library;
            script.onload = resolve;
            script.onerror = () => {
                library = null;
                reject(new Error('library'));
            };
            document.head.append(script);
        });
        await library;
        const paths = JSON.parse(config.dataset.faceModels);
        for (const name of names) {
            if (!loaded.has(name)) {
                loaded.set(name, (async () => {
                    const [manifest, binary] = await Promise.all(paths[name].map(url => fetch(url)));
                    if (!manifest.ok || !binary.ok) throw new Error('model');
                    const spec = await manifest.json();
                    const weights = faceapi.tf.io.decodeWeights(await binary.arrayBuffer(), spec[0].weights);
                    faceapi.nets[name].loadFromWeightMap(weights);
                })().catch(error => {
                    loaded.delete(name);
                    throw error;
                }));
            }
            await loaded.get(name);
        }
    };
    const options = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 1024, scoreThreshold: .35 });
    const rectangle = (box, image) => {
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const side = Math.min(width, height, Math.max(box.width, box.height) * 1.25);
        const x = Math.max(0, Math.min(width - side, box.x + (box.width - side) / 2));
        const y = Math.max(0, Math.min(height - side, box.y + (box.height - side) / 2));
        return [x / width, y / height, side / width, side / height].map(n => Math.floor(n * 10000));
    };
    const descriptor = async (image, rect) => {
        const [x, y, w, h] = rect.map(n => n / 10000);
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const side = Math.max(w * width, h * height) * 1.6;
        const centerX = (x + w / 2) * width;
        const centerY = (y + h / 2) * height;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 384;
        const context = canvas.getContext('2d');
        context.fillStyle = '#808080';
        context.fillRect(0, 0, 384, 384);
        context.drawImage(image, centerX - side / 2, centerY - side / 2, side, side, 0, 0, 384, 384);
        const faces = await faceapi.detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 384, scoreThreshold: .25 }))
            .withFaceLandmarks(true).withFaceDescriptors();
        const distance = face => {
            const box = face.detection.box;
            return Math.hypot(box.x + box.width / 2 - 192, box.y + box.height / 2 - 192);
        };
        const face = faces.filter(item => distance(item) < 100).sort((a, b) => distance(a) - distance(b))[0];
        return face?.descriptor;
    };
    window.familiaDetector = (config, image) => {
        let detections;
        let references;
        return {
            detect: async () => {
                detections ??= (async () => {
                    await image.decode();
                    await models(config, ['tinyFaceDetector']);
                    const results = await faceapi.detectAllFaces(image, options());
                    return results.map(face => rectangle(face.box, image));
                })().catch(error => { detections = null; throw error; });
                return detections;
            },
            near: async (x, y) => {
                await models(config, ['tinyFaceDetector']);
                const width = image.naturalWidth;
                const height = image.naturalHeight;
                const side = Math.min(width, height) * .48;
                const left = Math.max(0, Math.min(width - side, x * width - side / 2));
                const top = Math.max(0, Math.min(height - side, y * height - side / 2));
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 512;
                canvas.getContext('2d').drawImage(image, left, top, side, side, 0, 0, 512, 512);
                const faces = await faceapi.detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: .35 }));
                for (const face of faces) {
                    const box = face.box;
                    const result = rectangle({
                        x: left + box.x * side / 512, y: top + box.y * side / 512,
                        width: box.width * side / 512, height: box.height * side / 512,
                    }, image);
                    if (x * 10000 >= result[0] && x * 10000 <= result[0] + result[2] &&
                        y * 10000 >= result[1] && y * 10000 <= result[1] + result[3]) return result;
                }
                return null;
            },
            refresh: () => { references = null; },
            suggest: async rect => {
                await models(config, ['tinyFaceDetector', 'faceLandmark68TinyNet', 'faceRecognitionNet']);
                const target = await descriptor(image, rect);
                if (!target) return [];
                references ??= (async () => {
                    const response = await fetch(config.dataset.references);
                    if (!response.ok) throw new Error('references');
                    const candidates = await response.json();
                    const matches = [];
                    for (const candidate of candidates) {
                        const key = JSON.stringify([candidate.src, candidate.rect]);
                        if (vectors.has(key)) {
                            matches.push({ ...candidate, vector: vectors.get(key) });
                            continue;
                        }
                        const source = new Image();
                        source.src = candidate.src;
                        try {
                            await source.decode();
                            const vector = await descriptor(source, candidate.rect);
                            if (vector) {
                                vectors.set(key, vector);
                                matches.push({ ...candidate, vector });
                            }
                        } catch {
                            // Unavailable photos cannot provide a reference.
                        }
                    }
                    return matches;
                })().catch(error => { references = null; throw error; });
                const best = new Map();
                for (const item of await references) {
                    const distance = faceapi.euclideanDistance(target, item.vector);
                    if (distance < .57 && (!best.has(item.id) || distance < best.get(item.id).distance)) {
                        best.set(item.id, { id: item.id, name: item.name, distance, uncertain: distance >= .5 });
                    }
                }
                return [...best.values()].sort((a, b) => a.distance - b.distance).slice(0, 3);
            },
        };
    };
})();
