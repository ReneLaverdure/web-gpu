async function main(){
        const adapter = await navigator.gpu?.requestAdapter()
    const device = await adapter?.requestDevice()

    if (!device) {
        fail('need a browser that supports webGPU')
        return;
    }
    //get webGUP contect from canvas and confiure
    const canvas = document.querySelector('canvas')
    const context = canvas.getContext('webgpu')
    const presentationFormat = navigator.gpu.getPreferredCanvasFormat()
    context.configure({
        device,
        format: presentationFormat
    })

    const module = device.createShaderModule({
        label: 'doubling compute module',
        code: `
        @group(0) @binding(0) var<storage, read_write> data: array<f32>;
 
        @compute @workgroup_size(1) fn computeSomething(
        @builtin(global_invocation_id) id: vec3u
        ) {
        let i = id.x;
        data[i] = data[i] * 2.0;
        }
        `,
    })

    const pipeline = device.createComputePipeline({
        lable: 'doubling compute pipeline',
        layout: 'auto',
        compute: {
            module
        },
    })

    const input = new Float32Array([1, 3, 5])

    //create a buffer on gpu to hold computation 
    //input and output 
    const workBuffer = device.createBuffer({
        label: 'work buffer',
        size: input.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    })

    device.queue.writeBuffer(workBuffer, 0, input)
    
    //create buffer on gpu to copy results to 
    const resultBuffer = device.createBuffer({
        label: 'result buffer',
        size: input.byteLength,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
    })
    
    //setup bind group to tell shader which buffer use for computation 
    const bindGroup = device.createBindGroup({
        label: 'bindGroup for work buffer',
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            {binding: 0, resource: {buffer: workBuffer}}
        ]
    })

    
    //encode command for computation 
    const encoder = device.createCommandEncoder({
        label: 'doubling encoder'
    })
    const pass = encoder.beginComputePass({
        label: 'doubling compute pass'
    })

    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.dispatchWorkgroups(input.length)
    pass.end()
   
    //encode command to copy result to mappable buffer 
    encoder.copyBufferToBuffer(workBuffer, 0, resultBuffer, 0, resultBuffer.size)

    //finish encoding and submit commands
    const commandBuffer = encoder.finish()
    device.queue.submit([commandBuffer])

    await resultBuffer.mapAsync(GPUMapMode.READ)
    const result = new Float32Array(resultBuffer.getMappedRange().slice())


    console.log('input', input)
    console.log('result', result)

    resultBuffer.unmap()
}

main()
