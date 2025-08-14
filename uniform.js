const rand = (min, max) => {
  if (min === undefined) {
    min = 0;
    max = 1;
  } else if (max === undefined) {
    max = min;
    min = 0;
  }
  return min + Math.random() * (max - min);
};

async function main() {
  const adapter = await navigator.gpu?.requestAdapter();
  const device = await adapter?.requestDevice();

  if (!device) {
    fail("need a browser that supports webGPU");
    return;
  }
  //get webGUP contect from canvas and confiure
  const canvas = document.querySelector("canvas");
  const context = canvas.getContext("webgpu");
  const presentationFormat = navigator.gpu.getPreferredCanvasFormat();
  context.configure({
    device,
    format: presentationFormat,
  });

  //create shader module, one vertex and fragment
  const module = device.createShaderModule({
    label: "triangle shaders with uniforms",
    code: `
        struct OurStruct {
            color: vec4f,
            offset: vec2f,
        };
        struct OtherStruct {
            scale: vec2f
        }
 
        @group(0) @binding(0) var<uniform> ourStruct: OurStruct;
        @group(0) @binding(1) var<uniform> otherStruct: OtherStruct;
        @vertex fn vs(
        @builtin(vertex_index) vertexIndex : u32
        ) -> @builtin(position) vec4f {
            let pos = array(
                vec2f( 0.0,  0.5),  // top center
                vec2f(-0.5, -0.5),  // bottom left
                vec2f( 0.5, -0.5)   // bottom right
        );
 
        return vec4f(
            pos[vertexIndex] * otherStruct.scale + ourStruct.offset, 0.0, 1.0);
      }
 
      @fragment fn fs() -> @location(0) vec4f {
           return ourStruct.color;
      }
    `,
  });

  const pipeline = device.createRenderPipeline({
    label: "our hardcoded red triangle pipleine",
    layout: "auto",
    vertex: {
      module,
    },
    fragment: {
      module,
      targets: [{ format: presentationFormat }],
    },
  });
  //create 2 buffers for uniform values
  const staticUniformBufferSize =
    4 * 4 + // color is 4 32bit floats
    2 * 4 + // offset is 2 32bit floats
    2 * 4; // padding
  const uniformBufferSize = 2 * 4; // scale is 2 32bit floats 4bytes each

  const kColorOffset = 0;
  const kOffsetOffset = 4;

  const kScaleOffset = 0;

  const kNumObject = 100;
  const objectInfos = [];

  for (let i = 0; i < kNumObject; i++) {
    const staticUniformBuffer = device.createBuffer({
      label: `uniforms for obj: ${i}`,
      size: staticUniformBufferSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // create typeded array to hold value for uniforms
    const staticUniformValues = new Float32Array(staticUniformBufferSize / 4);
    staticUniformValues.set([rand(), rand(), rand(), 1], kColorOffset);
    staticUniformValues.set([rand(-0.9, 0.9), rand(-0.9, 0.9)], kOffsetOffset);
    device.queue.writeBuffer(staticUniformBuffer, 0, staticUniformValues);

    // create a typedarray to hold the values for the uniforms in JavaScript
    const uniformValues = new Float32Array(uniformBufferSize / 4);
    const uniformBuffer = device.createBuffer({
      label: `changing uniforms for obj: ${i}`,
      size: uniformBufferSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    const bindGroup = device.createBindGroup({
      label: `bind group for obj: ${i}`,
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: staticUniformBuffer } },
        { binding: 1, resource: { buffer: uniformBuffer } },
      ],
    });

    objectInfos.push({
      scale: rand(0.2, 0.5),
      uniformBuffer,
      uniformValues,
      bindGroup,
    });
  }

  console.log(objectInfos);

  const renderPassDescriptor = {
    label: "our basic canvas renderPass",
    colorAttachments: [
      {
        //view to be filled out when renderPass
        clearValue: [0.3, 0.3, 0.3, 1],
        loadOp: "clear",
        storeOp: "store",
      },
    ],
  };

  function render() {
    //get current texture from canvas context
    //set it texture to render to

    renderPassDescriptor.colorAttachments[0].view = context
      .getCurrentTexture()
      .createView();

    //make a command encoder to start encoding command
    const encoder = device.createCommandEncoder({ label: "our encoder" });

    //make render pass encoder to encode render speicif command
    const pass = encoder.beginRenderPass(renderPassDescriptor);
    pass.setPipeline(pipeline);
    const aspect = canvas.width / canvas.height;
    for (const {
      scale,
      bindGroup,
      uniformBuffer,
      uniformValues,
    } of objectInfos) {
      uniformValues.set([scale / aspect, scale], kScaleOffset);
      device.queue.writeBuffer(uniformBuffer, 0, uniformValues);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
    }

    //call our vertex shader 3 times
    pass.end();

    const commandBuffer = encoder.finish();
    device.queue.submit([commandBuffer]);
  }

  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const canvas = entry.target;
      const width = entry.contentBoxSize[0].inlineSize;
      const height = entry.contentBoxSize[0].blockSize;
      canvas.width = Math.max(
        1,
        Math.min(width, device.limits.maxTextureDimension2D),
      );
      canvas.height = Math.max(
        1,
        Math.min(height, device.limits.maxTextureDimension2D),
      );
    }
    render();
  });

  observer.observe(canvas);
}

main();
