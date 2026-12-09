import { DiagramComponent, DiagramService } from "ngx-reactome-diagram";
import { EdgeDefinition, NodeDefinition, Core } from 'cytoscape';
import { array } from 'vectorious';
import { Position } from "ngx-reactome-diagram/lib/model/diagram.model";
import { Injectable } from "@angular/core";
import { AttributeValue, EDGE_POINT_CLASS, Instance, LABEL_CLASS, RENDERING_CONSTS } from "src/app/core/models/reactome-instance.model";
import { DataService } from "src/app/core/services/data.service";
import { HyperEdge } from "./hyperedge";
import { InstanceConverter } from "./instance-converter";
import { REACTION_TYPES } from "src/app/core/models/reactome-schema.model";
import { getModificationNodes, getSelectionWithoutModifications } from "./node-alias";
import { PathwayDiagramComponent } from "../pathway-diagram.component";
import { PathwayDiagramValidator } from "./pathway-diagram-validator";
import { InstanceUtilities } from "src/app/core/services/instance.service";
import { SelectInstanceDialogService } from "src/app/schema-view/list-instances/components/select-instance-dialog/select-instance-dialog.service";
import { assignCompartmentZOrder, COMPARTMENT_LABEL_Z_INDEX } from "./compartment-z-order";
import { assignEntityZOrder } from "./entity-z-order";

@Injectable()
export class PathwayDiagramUtilService {
    diagramService: DiagramService | undefined = undefined;
    // Cache all converted HyperEdges for easy editing
    id2hyperEdge : Map<number|string, HyperEdge> = new Map();
    // For resizing
    private readonly RESIZE_NODE_LOCATIONS: string[] = ['ne', 'nw', 'se', 'sw'];
    
    constructor(private dataService: DataService,
        private validator: PathwayDiagramValidator,
        private converter: InstanceConverter,
        private instanceUtils: InstanceUtilities,
        private compartmentDialogService: SelectInstanceDialogService // Used to insert a compartment
    ) { }

    getDataService(): DataService {
        return this.dataService;
    }

    /**
     * Stack the compartments in cy by how they are laid out: a compartment inside the bounds of
     * another one is put above it (see compartment-z-order.ts).
     * @param cy
     */
    updateCompartmentZOrder(cy: Core) {
        assignCompartmentZOrder(cy);
    }

    /**
     * Stack the entities in cy by how they are laid out: an entity inside the bounds of another
     * one (e.g. a subunit drawn inside its complex) is put above it (see entity-z-order.ts).
     * @param cy
     */
    updateEntityZOrder(cy: Core) {
        assignEntityZOrder(cy);
    }

    private assignLabelToCompartment(node: any, cy: Core) {
        if (!node.isNode() || !node.hasClass(LABEL_CLASS))
            return; 
        const compartment = cy.getElementById(node.data('compartmentId'));
        if (!compartment) return; // Should not occur
        // Reasign the label
        const label = node.data('displayName');
        compartment.data('displayName', label);
        // Adjust label's position
        const labelPos = node.position();
        const compartPos = compartment.position();
        // This is the default position for compartments
        const bottomRightPos = {
            x: compartPos.x + compartment.width() / 2,
            y: compartPos.y + compartment.height() / 2,
        };

        const font = this.converter.getFontStyle(compartment);
        const labelWidth = this.converter.measureTextWidth(label, font);
        const labelHeight = this.converter.measureTextHeight(font);
        const textX = labelPos.x - compartPos.x - compartment.width() / 2 - labelWidth / 2;
        const textY = labelPos.y - compartPos.y - compartment.height() / 2 - labelHeight / 2 - 2;
        compartment.data('textX', textX);
        compartment.data('textY', textY);
        // We can remove this node now
        cy.remove(node);
    }

    /**
     * To enable the change the compartment's label, we add a new node for the lable. 
     * Instead of working with the label directly, we use this indirect way since the compartment
     * is better not draggable, which disable the drag action for label (i.e. ondrag is not called!).
     * @param node 
     * @returns 
     */
    private enableCompartmentEditing(node: any, cy: Core) {
        // Use class to detemine node type always
        if (!node.isNode() || !node.hasClass('Compartment'))
            return;
        // Label is tied with outer layer if the compartment has two layers
        // The second case should not occur. Put it here just in case.
        // Always use class to determine node type.
        if (node.hasClass('inner') || node.hasClass(LABEL_CLASS))
            return;
        // Check the label's bounds
        const label = node.data('displayName');
        if (!label)
            return; // Just in case
        const font = this.converter.getFontStyle(node);
        const labelWidth = this.converter.measureTextWidth(label, font);
        const labelHeight = this.converter.measureTextHeight(font);
        
        //TODO: Need to adjust the label. It is a bit off from the original label!!!
        // const marginX = parseInt(node.style('text-margin-x')) || 0; // Horizontal margin
        // const marginY = parseInt(node.style('text-margin-y')) || 0; // Vertical margin
        const textX = node.data('textX') || 0;
        const textY = node.data('textY') || 0;
        // Calculate label bounding box
        const nodePos = node.position();
        // The default label position is at the bottom-right corner
        const labelPos = {
            x: nodePos.x + node.width() / 2 + textX + labelWidth / 2,
            y: nodePos.y + node.height() / 2 + textY + labelHeight / 2 + 2 // For some reason, there is 2 px offset
        };
        
        let nodeId = node.id() + '-label'
        const labelNode : NodeDefinition = {
            data: {
                id: nodeId,
                // used to track the original compartment
                // We may parse nodeId. But this is an easier and simplier way.
                compartmentId: node.id(),
                displayName: label,
                width: labelWidth,
                height: labelHeight,
                textX: 0,
                textY: 0
            },
            // Flag this as an edge point node
            classes: [...node.classes(), LABEL_CLASS],
            position: labelPos,
        };
        const newNode = cy.add(labelNode)[0];
        // Apply style after node creation can bypass the warning such as: 
        // Setting a style bypass at element creation should be done only when absolutely necessary.
        newNode.style(
            {
                'text-valign': 'center',
                'text-halign': 'center',
                'z-index': COMPARTMENT_LABEL_Z_INDEX, // Above every compartment layer
                'background-opacity': 0,     // Hide the node's background
                'border-width': 0 // Don't show border for the label node
            },
        );
        node.data('displayName', '');
        return newNode;
    }

    handleInstanceEdit(attribute: string|undefined, instance: Instance | undefined, diagram: PathwayDiagramComponent) {
        if (instance === undefined || attribute === undefined)
            return;
        // Need to get the actual instance. The passed instance is just a shell retried from ngrx store
        this.dataService.fetchInstance(instance.dbId).subscribe((instance: Instance) => {
            // Don't change the order. The hyperEdge should be set first
            this.setHyperEdgeForValidator(instance, attribute, diagram);
            this.validator.handleInstanceEdit(instance, attribute, diagram?.diagram?.cy);
        });
    }

    private setHyperEdgeForValidator(instance: Instance, attribute: string, diagram: PathwayDiagramComponent) {
        if (!instance || !attribute)
            return;
        let hyperEdge = this.id2hyperEdge.get(instance.dbId);
        if (this.validator.needReactionValidation(instance, attribute) && !hyperEdge) {
            hyperEdge = this.enableReactionEditing(instance.dbId, diagram?.diagram);
        }
        this.validator.hyperEdge = hyperEdge;
    }

    handleInstanceReset(resetData: any, diagram: PathwayDiagramComponent) {
        if (!resetData.modifiedAttributes || !resetData.dbId)
            return;
        // Need to get the actual instance. The passed instance is just a shell retried from ngrx store
        this.dataService.fetchInstance(resetData.dbId).subscribe((instance: Instance) => {
            for (let att of resetData.modifiedAttributes) {
                // Must set up the hyperEdge first to validate the instance
                this.setHyperEdgeForValidator(instance, att, diagram);
                this.validator.handleInstanceEdit(instance, att, diagram?.diagram?.cy);
            }
        });
    }

    select(diagram: DiagramComponent, dbId: any) {
        if (diagram === undefined || diagram.cy === undefined)
            return; // Nothing to do if nothing displayed
        let dbIds: any[] = [];
        if (typeof dbId === 'string' && dbId.includes(',')) {
            for (let id of dbId.split(','))
                dbIds.push(Number(id));
        }
        else 
            dbIds = [Number(dbId)];
        // To avoid doing anything from the diagram selection,
        // check if these dbids have been selected already.
        // If true, do nothing. 
        const selectedElements = diagram.cy.$(':selected');
        const selectedDbIds = Array.from(new Set(selectedElements.map((element:any) => element.data('reactomeId'))));
        const areSame = (selectedDbIds.length === dbIds.length && selectedDbIds.every(dbId => dbIds.includes(dbId)));
        if (areSame) // Or nothing to be selected
            return; 
        this.clearSelection(diagram);
        if (dbIds.length > 0) {
            // Only one instance can be selected in the diagram (based on the new pathway browser, Oct 11, 2025)
            diagram.select(dbIds[0], diagram.cy);
            if (diagram.cyCompare) {
                // Let's just call select again for diagram.cyCompare to make sure it is selected
                diagram.select(dbIds[0], diagram.cyCompare);
            }
            // An explicit comma-separated list still selects every id in it. Nothing in the diagram
            // itself produces one; it comes from the Diagram sync QA check's "highlight in diagram",
            // which has to show both ends of a FlowLine (the flagged event and the precedingEvent it
            // is missing) at once. Selecting only the first would hide the very pair being reported.
            // diagram.select() is not called again for these, since it may clear the first selection.
            for (const extraId of dbIds.slice(1)) {
                diagram.cy.elements()
                    .filter((element: any) => element.data('reactomeId') === extraId)
                    .select();
            }
            // This is a hack. It should be handled by diagram. However, for some reason,
            // it is blocked.
            diagram.cy.animate({
                fit: {
                    eles: diagram.cy.$(':selected'),
                    padding: 100 // Use 100 as in the original code
                },
                duration: 1000,
                easing: "ease-in-out"
            });
        }
    }

    isDbIdSelected(diagram: DiagramComponent, dbId: number) {
        if (!diagram.cy)
            return; // Make sure cy exists
        // Check cyCompare first if it exists
        if (diagram.cyCompare) {
            const selectedElements = diagram.cyCompare.$(':selected');
            const selectedDbIds = Array.from(new Set(selectedElements.map((element:any) => element.data('reactomeId'))));
            if (selectedDbIds.includes(dbId)) {
                return true;
            }
        }
        const selectedElements = diagram.cy.$(':selected');
        const selectedDbIds = Array.from(new Set(selectedElements.map((element:any) => element.data('reactomeId'))));
        return selectedDbIds.includes(dbId);
    }

    /**
     * Whether an object with this dbId is currently displayed in the diagram (in either
     * cy or, for a compared diagram, cyCompare), regardless of whether it is selected.
     * Used by "Find by dbId" to tell "not on this diagram" apart from a failed selection.
     */
    isDbIdInDiagram(diagram: DiagramComponent, dbId: number): boolean {
        if (diagram?.cy?.elements().some((element: any) => element.data('reactomeId') === dbId))
            return true;
        return !!diagram?.cyCompare?.elements().some((element: any) => element.data('reactomeId') === dbId);
    }

    clearSelection(diagram: DiagramComponent) {
        if (diagram.cy) {
            diagram.cy.$(':selected').unselect();
            // diagram.cy.fit(100);
        }
    }

    isEdgeEditable(element: any): boolean {
        if (element === undefined || element === null)
            return false;
        // A reaction node is a node. But its dbId should be used
        // in id2hyperEdges if the reaction for this node has been expanded.
        // Therefore, we don't need to check if the element is an edge.
        const dbId = element.data('reactomeId');
        if (dbId && this.id2hyperEdge.has(dbId))
            return true;
        return false; // default
    }

    isPathwayDeletable(pathwayElm: any) {
        const connectedEdges = pathwayElm.connectedEdges();
        if (connectedEdges && connectedEdges.length > 0)
            return false;
        return true;
    }

    deletePathwayNode(pathwayElm: any, diagram: DiagramComponent) {
        diagram.cy.remove(pathwayElm);
    }

    isNodeDeletable(nodeElm: any) {
        const connectedEdges = nodeElm.connectedEdges();
        if (connectedEdges && connectedEdges.length > 0)
            return false;
        return true;
    }

    deleteNode(nodeElm: any, diagram: DiagramComponent) {
        diagram.cy.remove(nodeElm);
    }

    /**
     * Compartments may have two nodes for double layers. Both of them should be deleted.
     * @param compartment 
     * @param diagram 
     */
    deleteCompartment(compartment: any, diagram: DiagramComponent) {
        // Compartment may be referred by three types of nodes: inner, outer, and label
        // To make it easy, we will delete it one by one
        if (!compartment.hasClass('Compartment'))
            return;
        // Got id first
        let compartmentId = compartment.id();
        // The id has two parts: graph id and inner or outer
        compartmentId = compartmentId.split('-')[0];
        // Remove label if any: one layer compartment
        let label = diagram.cy.$('#' + compartmentId + '-label');
        if (label.length > 0) 
            diagram.cy.remove(label);   
        // Two-layered compartment
        label = diagram.cy.$('#' + compartmentId + '-outer-label');
        if (label.length > 0)
            diagram.cy.remove(label);
        let inner = diagram.cy.$('#' + compartmentId + '-inner');
        if (inner.length > 0) {
            this.disableResizeCompartment(inner, diagram);
            diagram.cy.remove(inner);
        }   
        let outer = diagram.cy.$('#' + compartmentId + '-outer');
        if (outer.length > 0) {
            this.disableResizeCompartment(outer, diagram);
            diagram.cy.remove(outer);
        }
        // Maybe just a one-layer compartment
        // Note: one layer compartment (i.e. membrane) is added as outer-class node.
        // However, regardless, keep the code here just in case.
        let onelayer = diagram.cy.$('#' + compartmentId);
        if (onelayer.length > 0) {
            this.disableResizeCompartment(onelayer, diagram);
            diagram.cy.remove(onelayer);
        }
    }

    /**
     * Insert a new compartment into the diagram.
     * @param diagram 
     */
    insertCompartment(diagram: DiagramComponent) {
        // We will get the needed attribute from the pathway class, which should be loaded
        this.dataService.fetchSchemaClass('Pathway').subscribe(pathway => {
            let compartmentAtt = pathway.attributes?.filter(att => att.name === 'compartment')[0] || undefined;
            if (!compartmentAtt) {
                console.log('Cannot find the compartment attribute in Pathway for insertCompartment')
                return;
            }
            // Make a copy so that we can limit it to a single value selection
            compartmentAtt = {
                ...compartmentAtt,
                cardinality: '1'
            };
            const attributeValue: AttributeValue = {
                attribute: compartmentAtt,
                value: undefined
            };
            const matDialogRef = this.compartmentDialogService.openDialog(attributeValue);
            matDialogRef.afterClosed().subscribe(compartment => {
                if (!compartment || (Array.isArray(compartment) && compartment.length === 0)) // Most likely the dialog is cancelled
                    return;
                // Use the first compartment only
                const newNodes = this.converter.convertCompartmentToNodes(compartment[0], this, diagram.cy);
                if (newNodes.length > 0) {
                    // Default is editing for users to make any necessary changes.
                    this.enableCompartmentEditing(newNodes[0], diagram.cy);
                }
            });
        });
    }

    /**
     * Tag FlowLines loaded from a saved diagram the way createFlowLine() tags new ones. ngx-reactome-diagram
     * converts a diagram's links into plain edges with classes ['production', 'outgoing'] only - no reactomeId,
     * hyperEdgeId or edgeType - so without this they show the generic edge menu and cannot be removed.
     * Interaction links get the same classes and cannot be told apart, but the backend saves any edge without
     * a reactomeId as a FlowLine anyway. Entity set links ('set-to-member') are left alone.
     * @param cy
     */
    markLoadedFlowLines(cy: Core) {
        cy.edges('.production').forEach((edge: any) => {
            if (edge.hasClass('reaction') || edge.data('reactomeId') || edge.data('edgeType'))
                return;
            edge.data('edgeType', 'FlowLine');
            edge.data('hyperEdgeId', edge.source().data('reactomeId') + '-' + edge.target().data('reactomeId'));
            // The library adds links as unselectable; new FlowLines are selectable.
            edge.selectify();
        });
    }

    // Make sure this works for the following case:
    // 1. Only one element is selected and that element is not this element: one of them is ProcessNode and another is 
    // any PE node
    // 2. Two lements are selected, one of them is this element: one of the is ProcessNode and another is any PE node.
    isFlowLineAddable(element: any, diagramComp: PathwayDiagramComponent): boolean {
        // Only editing component can support adding a flow line.
        if (!diagramComp.isEditing || !element)
            return false;
        // Not cy.$(':selected'): an entity's PTMs are selected with it, and counting them hid this
        // action for every entity with PTMs. See getSelectionWithoutModifications().
        const selectedElements = getSelectionWithoutModifications(diagramComp.diagram.cy);
        if (selectedElements.length == 1) {
            const selectedElement = selectedElements[0];
            if (selectedElement === element)
                return false; // Basically there is only one selected element, itself
            // Make sure one of them is a ProcessNode
            // Apparently some pathway node is called "Interacting Pathway". Therefore, check pathway is better
            if (element.classes().includes('Pathway') && selectedElement.classes().includes('PhysicalEntity'))
                return true;
            if (selectedElement.classes().includes('Pathway') && element.classes().includes('PhysicalEntity'))
                return true;
        }
        else if (selectedElements.length == 2 && selectedElements.filter((el: any) => el === element).length > 0) {
            const elm1 = selectedElements[0];
            const elm2 = selectedElements[1];
            // Make sure one of them is a ProcessNode
            if (elm1.classes().includes('Pathway') && elm2.classes().includes('PhysicalEntity'))
                return true;
            if (elm2.classes().includes('Pathway') && elm1.classes().includes('PhysicalEntity'))
                return true;
        }
        return false; // default
    }

    addFlowLine(elementUnderMouse: any, diagramComp: PathwayDiagramComponent) {
        // Ensure exactly two nodes are selected, not counting the PTMs selected with an entity
        // (see isFlowLineAddable).
        const selectedElements = getSelectionWithoutModifications(diagramComp.diagram.cy);
        if (selectedElements.length !== 2) {
            return; // Must have exactly two selected nodes
        }
        
        // Find the other selected element (not the elementUnderMouse)
        const selectedElement = selectedElements.filter((el: any) => el !== elementUnderMouse)[0];
        if (!selectedElement) {
            return; // Should not happen if we have exactly 2 selected elements
        }
        
        // Get reactomeId from element data, not dbId
        const selectedReactomeId = selectedElement.data('reactomeId');
        const targetReactomeId = elementUnderMouse.data('reactomeId');
        
        if (!selectedReactomeId || !targetReactomeId) {
            return; // Both elements must have reactomeId
        }
        
        // Follow the same logic to add a new reaction
        // We need HyperEdge to make the code simpler
        const reactomeId = selectedReactomeId + '-' + targetReactomeId;
        const hyperEdge = new HyperEdge(this, diagramComp.diagram.cy, reactomeId);
        hyperEdge.createFlowLine(selectedElement, elementUnderMouse, this, diagramComp.diagram.cy);
        this.id2hyperEdge.set(reactomeId, hyperEdge);
    }

    deleteHyperEdge(element: any) {
        if (!element) return; 
        const dbId = this.getHyperEdgeId(element);
        if (!dbId || !this.id2hyperEdge.has(dbId))
            return; // Do nothing. No hyper edge associated with this dbId
        const hyperEdge = this.id2hyperEdge.get(dbId);
        if (!hyperEdge) return; // Just in case. This should not occur
        hyperEdge.delete();
        // Remove it from the register.
        this.id2hyperEdge.delete(dbId);
    }

    addNewEvent(event: Instance, cy: Core) {
        // For the time being, we will use this simple check only.
        // But the actual check should be based on schema class tree in the future
        if (REACTION_TYPES.includes(event.schemaClassName)) {
            // For threading issue, we have to do like this way instead of creating an HyperEdge directly by converter.
            const hyperEdge = new HyperEdge(this, cy, event.dbId);
            this.id2hyperEdge.set(event.dbId, hyperEdge);
            // The following call is carried out in a promise. Therefore, don't do
            // anything that relies the finish of this function call!
            hyperEdge.createFromEvent(event, this.dataService, this.converter);
        }
        // Handle pathway
        else {
            // Add as a process node
            this.converter.convertPathwayToNode(event, this, cy);
        }
    }
    
    /**
     * Check if the passed event instance has been added in the diagram already.
     * @param event
     * @param cy 
     */
    isEventAdded(event: Instance, cy: Core): boolean {
        // We just check if any element has this dbId
        // If a reaction has been added, an edge and a reaction node should have this.
        const exitedNodes = cy.nodes().filter(node => node.data('reactomeId') === event.dbId);
        return exitedNodes.length > 0;
    }

    moveModifications(node: any, event: any, previousDragPos: Position) {
        // Find if there is any Modification nodes for the passed node
        const modificationNodes = getModificationNodes(node, event.cy);
        if (!modificationNodes || modificationNodes.length === 0)
            return;
        // If node and any modification nodes are selected together, we will bypass.
        if (modificationNodes.some((modNode: any) => modNode.selected() && node.selected())) {
            return;
        }
        const pos = node.position();
        let deltaX = pos.x - previousDragPos.x;
        let deltaY = pos.y - previousDragPos.y;
        for (let modificationNode of modificationNodes) {
            const pos = modificationNode.position();
            const newPos = {
                x: pos.x + deltaX,
                y: pos.y + deltaY
            };
            // Have to give it a new position object so that the label 
            // can be updated. Don't modify the position directly!!!
            modificationNode.position(newPos);
        }
    }

    /**
     * Constrain a dragged Modification node so that it can only slide along the
     * boundary of the node it is attached to.
     * @param modNode the Modification node being dragged
     * @param cy
     */
    snapModificationToParentBoundary(modNode: any, cy: Core) {
        const parent = this.getModificationParent(modNode, cy);
        if (!parent)
            return;
        const newPos = this.getClosestPointOnBoundary(modNode.position(),
            parent.position(),
            parent.data('width'),
            parent.data('height'));
        // Have to give it a new position object so that the label
        // can be updated. Don't modify the position directly!!!
        modNode.position(newPos);
    }

    private getModificationParent(modNode: any, cy: Core): any {
        // nodeId is the parent's cytoscape id. Prefer it over nodeReactomeId since
        // the same entity may be drawn more than once in a diagram.
        const nodeId = modNode.data('nodeId');
        if (nodeId !== undefined && nodeId !== null) {
            const parent = cy.getElementById(String(nodeId));
            if (parent && parent.length > 0)
                return parent;
        }
        const nodeReactomeId = modNode.data('nodeReactomeId');
        if (nodeReactomeId === undefined || nodeReactomeId === null)
            return undefined;
        const parents = cy.nodes().filter((n: any) => n.data('reactomeId') === nodeReactomeId && !n.hasClass('Modification'));
        return parents.length > 0 ? parents[0] : undefined;
    }

    /**
     * Find the point on the boundary of the rectangle, defined by its center, width and height,
     * that is closest to the passed point.
     */
    private getClosestPointOnBoundary(point: Position, center: Position, width: number, height: number): Position {
        const left = center.x - width / 2.0;
        const right = center.x + width / 2.0;
        const top = center.y - height / 2.0;
        const bottom = center.y + height / 2.0;
        const x = Math.min(Math.max(point.x, left), right);
        const y = Math.min(Math.max(point.y, top), bottom);
        // Outside the rectangle: the clamped point is already on the boundary
        if (x !== point.x || y !== point.y)
            return { x, y };
        // Inside the rectangle: project to the nearest edge
        const toLeft = x - left;
        const toRight = right - x;
        const toTop = y - top;
        const toBottom = bottom - y;
        const min = Math.min(toLeft, toRight, toTop, toBottom);
        if (min === toLeft) return { x: left, y };
        if (min === toRight) return { x: right, y };
        if (min === toTop) return { x, y: top };
        return { x, y: bottom };
    }

    resizeCompartment(node: any, e: any, previousDragPos: Position) {
        // Used to determine the direction
        const nodeId = node.data('id') as string;
        const pos = node.position();
        let deltaX = pos.x - previousDragPos.x;
        let deltaY = pos.y - previousDragPos.y;
        const compartmentId = node.data('compartment');
        const compartment = e.cy.$('#' + compartmentId);
        if (compartment !== undefined && compartment.length > 0) {
            // store previous bounds
            const oldPos = compartment.position();
            const oldW = compartment.data('width');
            const oldH = compartment.data('height');

            const new_pos = {
                x: oldPos.x + deltaX / 2.0,
                y: oldPos.y + deltaY / 2.0
            };
            // apply position update first
            compartment.position(new_pos);

            if (nodeId.endsWith('_sw') || nodeId.endsWith('_se')) {
                deltaY = -deltaY; // Flip the direction: negative for reduce the height. But the position should be right.
            }
            if (nodeId.endsWith('_ne') || nodeId.endsWith('_se')) {
                deltaX = -deltaX; // Flip the direction: negative for redue the width
            }

            const newW = oldW - deltaX;
            const newH = oldH - deltaY;
            compartment.data('width', newW);
            compartment.data('height', newH);

            // Move modification nodes attached to this compartment that sit on edges
            this.moveModificationNodesOnResize(compartment, oldPos, oldW, oldH, new_pos, newW, newH, e.cy);

            this.updateResizeNodesPosition(compartment, nodeId, e.cy);
            this.ensureTwoLayerCompartment(compartment, nodeId, e.cy);
        }
    }

    /**
     * Move modification nodes attached to a compartment when the compartment is resized.
     * If a modification node sits on an edge (within tolerance), snap it to the new edge position.
     */
    private moveModificationNodesOnResize(compartment: any,
        oldPos: Position, oldW: number, oldH: number,
        newPos: Position, newW: number, newH: number,
        cy: Core) {
        if (!compartment.data('reactomeId')) return;
        const mods = getModificationNodes(compartment, cy).filter((n: any) => !n.hasClass('resizing'));
        if (!mods || mods.length === 0) return;

        const tol = 8; // tolerance in pixels to consider alignment

        const oldLeft = oldPos.x - oldW / 2.0;
        const oldRight = oldPos.x + oldW / 2.0;
        const oldTop = oldPos.y + oldH / 2.0;
        const oldBottom = oldPos.y - oldH / 2.0;

        const newLeft = newPos.x - newW / 2.0;
        const newRight = newPos.x + newW / 2.0;
        const newTop = newPos.y + newH / 2.0;
        const newBottom = newPos.y - newH / 2.0;

        for (let mod of mods) {
            const mPos = mod.position();
            let moved = false;
            const newMPos = { x: mPos.x, y: mPos.y };

            // east/west: compare x to oldRight/oldLeft
            if (Math.abs(mPos.x - oldRight) <= tol) {
                newMPos.x = newRight;
                moved = true;
            } else if (Math.abs(mPos.x - oldLeft) <= tol) {
                newMPos.x = newLeft;
                moved = true;
            }

            // north/south: compare y to oldTop/oldBottom
            if (Math.abs(mPos.y - oldTop) <= tol) {
                newMPos.y = newTop;
                moved = true;
            } else if (Math.abs(mPos.y - oldBottom) <= tol) {
                newMPos.y = newBottom;
                moved = true;
            }

            // Keep the modification on the boundary (e.g. when shrinking moves an edge past it)
            const snapped = this.getClosestPointOnBoundary(newMPos, newPos, newW, newH);
            if (moved || snapped.x !== mPos.x || snapped.y !== mPos.y) {
                mod.position(snapped);
            }
        }
    }

    /**
     * Move a compartment and its sibling layer (if it exists) together.
     * This ensures both inner and outer layers of a compartment move as one unit.
     * @param compartment The compartment node being dragged
     * @param event The drag event
     * @param previousDragPos The previous position before dragging
     */
    moveCompartmentLayers(compartment: any, event: any, previousDragPos: Position) {
        const deltaX = compartment.position().x - previousDragPos.x;
        const deltaY = compartment.position().y - previousDragPos.y;

        // Move the sibling layer by the same delta.
        // A sibling or label that is itself being dragged (both selected, e.g. right after Insert
        // Compartment, which selects both layers) is already moved by cytoscape: moving it here too
        // moved it twice as far, and each layer's handler then moved the other again.
        let {isInner, other } = this.getSiblingCompartment(compartment, event.cy);
        if (other && other.length > 0 && !other.grabbed()) {
            const otherPos = other.position();
            other.position({ x: otherPos.x + deltaX, y: otherPos.y + deltaY });
        }

        // Move any label nodes associated with this compartment (or its sibling). With both layers
        // dragged, each layer's handler would move the labels, so only the outer layer's handler does.
        if (other && other.length > 0 && other.grabbed() && isInner)
            return;
        const ids = [compartment.id(), ...(other && other.length > 0 ? [other.id()] : [])];
        event.cy.nodes().filter((node: any) =>
            node.hasClass(LABEL_CLASS) && ids.includes(node.data('compartmentId')) && !node.grabbed()
        ).forEach((label: any) => {
            const p = label.position();
            label.position({ x: p.x + deltaX, y: p.y + deltaY });
        });
    }

    /**
     * Make sure the two layers of compartment are in correct order: i.g. the outter layer is always 
     * out and the inner layer is alway in.
     * @param compartment
     * @param cy 
     */
    private ensureTwoLayerCompartment(compartment: any, 
        resizeNodeId: string,                             
        cy: Core) 
    {
        let { isInner, other } = this.getSiblingCompartment(compartment, cy);

        // Figure out which is inner and which is outer
        let inner = undefined;
        let outer = undefined;
        if (isInner) {
            inner = compartment;
            outer = other;
        }
        else {
            inner = other;
            outer = compartment;
        }

        // Nothing needs to be done in case the compartment has only one layer
        if (inner === undefined || outer === undefined ||
            inner.length === 0 || outer.length === 0) // Cytoscape.js actually returns an empty array
            return;

        // inner dimensions
        let i_w = inner.data('width');
        let i_h = inner.data('height');
        let i_p = inner.position();
        let i_x = i_p.x;
        let i_y = i_p.y;
        let i_left_x = i_x - i_w / 2.0;
        let i_bottom_y = i_y - i_h / 2.0;
        let i_right_x = i_x + i_w / 2.0;
        let i_top_y = i_y + i_h / 2.0;
        // outer dimensions
        let o_w = outer.data('width');
        let o_h = outer.data('height');
        let o_x = outer.position().x;
        let o_y = outer.position().y;
        let o_left_x = o_x - o_w / 2.0;
        let o_bottom_x = o_y - o_h / 2.0;
        let o_right_x = o_x + o_w / 2.0;
        let o_top_y = o_y + o_h / 2.0;
        // Make sure the outer is wrapping the inner
        // Here we will check all four edges one by one to avoid permutation
        // Check west
        if (resizeNodeId.endsWith('_nw') || resizeNodeId.endsWith('_sw')) {
            if (o_left_x > i_left_x) {
                const deltaX = o_left_x - i_left_x;
                if (isInner) { // increase
                    o_w += deltaX;
                    o_x -= deltaX / 2.0;
                }
                else { // reduce
                    i_w -= deltaX;
                    i_x += deltaX / 2.0;
                }
            }
        }
        // Check east
        if (resizeNodeId.endsWith('_ne') || resizeNodeId.endsWith('_se')) {
            if (o_right_x < i_right_x) {
                const deltaX = i_right_x - o_right_x;
                if (isInner) {
                    o_w += deltaX;
                    o_x += deltaX / 2.0;
                }
                else {
                    i_w -= deltaX;
                    i_x -= deltaX / 2.0;
                }
            }
        }
        // Check north
        if (resizeNodeId.endsWith('_nw') || resizeNodeId.endsWith('_ne')) {
            if (o_bottom_x > i_bottom_y) {
                const deltaY = o_bottom_x - i_bottom_y;
                if (isInner) { // increase the height
                    o_h += deltaY;
                    o_y -= deltaY / 2.0;
                }
                else {
                    i_h -= deltaY;
                    i_y += deltaY / 2.0;
                }
            }
        }
        // Check south
        if (resizeNodeId.endsWith('_sw') || resizeNodeId.endsWith('_se')) {
            if (o_top_y < i_top_y) {
                const deltaY = i_top_y - o_top_y;
                if (isInner) {
                    o_h += deltaY;
                    o_y += deltaY / 2.0;
                }
                else {
                    i_h -= deltaY;
                    i_y -= deltaY / 2.0;
                }
            }
        }
        if (isInner) {
            outer.position({x: o_x, y: o_y});
            outer.data('width', o_w);
            outer.data('height', o_h);
        }
        else {
            inner.position({x: i_x, y: i_y});
            inner.data('width', i_w);
            inner.data('height', i_h);
        }
    }

   /**
     * Compartment may have two layers, both of which are displayed as nodes.
     * Use this method to find the other one.
     * @param compartment 
     */
    getSiblingCompartment(compartment: any, cy: Core) {
        let compartmentId = compartment.id();
        // The id has two parts: graph id and inner or outer
        let tokens = compartmentId.split('-');
        let isInner = tokens[1] === 'inner';
        let otherId = tokens[0] + '-' + (isInner ? 'outer' : 'inner');
        let other = cy.$('#' + otherId);
        return { isInner, other };
    }

    private updateResizeNodesPosition(compartment: any,
        nodeId: string,
        cy: Core
    ) {
        // Need to update other resizing nodes for this compartment
        const compartmentWidth = compartment.data('width');
        const compartmentHeight = compartment.data('height');
        const compartmentPos = compartment.position();
        const compartmentId = compartment.data('id');
        for (let location of this.RESIZE_NODE_LOCATIONS) {
            const resizeNodeId = this.createResizeNodeId(compartmentId, location);
            if (resizeNodeId === nodeId)
                continue;
            const resizeNode = cy.$('#' + resizeNodeId);
            if (resizeNode === undefined) 
                continue; // This should not happen
            const resizeNodePos = this.getResizeNodePosition(location,
                 compartmentPos, 
                 compartmentWidth, 
                 compartmentHeight);
            resizeNode.position(resizeNodePos);
        }
    }

    /**
     * Add resizing widgets as nodes to the compartment so that the user can resize the compartment
     * by dragging these widgets.
     * @param compartment
     */
    enableResizeCompartment(compartment: any,
        diagram: DiagramComponent
    ) {
        // console.debug('Resizing compartment: ', compartment);
        const position : Position = compartment.position();
        const width = compartment.data('width');
        const height = compartment.data('height');
        for (let location of this.RESIZE_NODE_LOCATIONS) {
            let nodePosition: Position = this.getResizeNodePosition(location, position, width, height);
            const nodeData = {
                id: this.createResizeNodeId(compartment.data('id'), location),
                compartment: compartment.data('id'),
                // Mimic the same data structure of Modification
                // so that we can have the same code to handle its behavior.
                nodeReactomeId: compartment.data('reactomeId'),
                //TODO: To be determined the best size of these nodes
                width: '16px',
                height: '16px',
                displayName: '' // Add this for "Modification" node type to avoid an error!
            };
            const node: NodeDefinition = {
                data: nodeData,
                position: nodePosition,
                //TODO: Will create a new class css for resizing.
                // Borrow nodeAttachment (modification) for the timebeing
                classes: ['Modification', 'resizing']
            };
            // Above every entity, which is stacked by nesting (see entity-z-order.ts): otherwise
            // the widgets of a subunit drawn inside a complex would be partly under that subunit.
            diagram.cy.add(node).style('z-index', COMPARTMENT_LABEL_Z_INDEX);
        }
    }

    private getResizeNodePosition(location: string, nodePos: Position, nodeWidth: number, nodeHeight: number) {
        let nodePosition: Position = { x: 0, y: 0 };
        // Divided by 2.0 for easy typing
        nodeWidth = nodeWidth / 2.0;
        nodeHeight = nodeHeight / 2.0;
        // Create four nodes at the four corners of this compartment
        // North-west (top-left)
        if (location === 'nw') {
            nodePosition.x = nodePos.x - nodeWidth;
            nodePosition.y = nodePos.y - nodeHeight;
        }
        else if (location === 'ne') {
            nodePosition.x = nodePos.x + nodeWidth;
            nodePosition.y = nodePos.y - nodeHeight;
        }
        else if (location === 'sw') {
            nodePosition.x = nodePos.x - nodeWidth;
            nodePosition.y = nodePos.y + nodeHeight;
        }
        else if (location === 'se') {
            nodePosition.x = nodePos.x + nodeWidth;
            nodePosition.y = nodePos.y + nodeHeight;
        }
        return nodePosition;
    }

    private createResizeNodeId(nodeId: string,
        location: string
    ) {
        return nodeId + "_resize_node_" + location;
    }

    /**
     * Remove resizing widget nodes added to the compartment.
     * @param compartment
     */
    disableResizeCompartment(compartment: any,
            diagram: DiagramComponent
    ) {
        // The ids of these nodes should have the following patterns
        const resize_id = this.createResizeNodeId(compartment.data('id'), '');
        const resizeNodes = diagram.cy.nodes().filter((node: any) => {
            const id = node.data('id') as string;
            return id.startsWith(resize_id);
        });
        if (resizeNodes)
            diagram.cy.remove(resizeNodes);
    }

    /**
     * Remove any resizing widget nodes left in the diagram, regardless of which compartment(s)
     * they belong to. Used to guarantee a clean slate (e.g. when editing is (re)enabled) so a
     * compartment can never get stuck showing resize widgets with no way to dismiss them.
     */
    disableAllResizing(diagram: DiagramComponent): void {
        const widgets = diagram.cy.nodes('.resizing');
        if (widgets.length > 0)
            diagram.cy.remove(widgets);
    }

    /**
     * Fix (or unfix) all compartment nodes, including their inner/outer layers and label nodes,
     * so they stay put while other nodes are moved around. A fixed compartment pans the view when
     * dragged, the same as the background. Use ungrabify() rather than lock(): cytoscape skips
     * ungrabbable nodes even when they are part of a dragged multi-selection, and lock() would be
     * serialized into the uploaded JSON by jsons().
     * @param diagram
     * @param fixed
     */
    setCompartmentsFixed(diagram: DiagramComponent, fixed: boolean): void {
        const compartments = diagram.cy.nodes('.Compartment');
        if (!fixed) {
            compartments.grabify().unpanify();
            return;
        }
        compartments.ungrabify().panify();
        // A fixed compartment should not be resized either
        const compartmentIds = new Set(compartments.map((node: any) => node.id()));
        const widgets = diagram.cy.nodes('.resizing').filter((widget: any) => compartmentIds.has(widget.data('compartment')));
        if (widgets.length > 0)
            diagram.cy.remove(widgets);
    }

    /**
     * Remove a node representing a connecting point from the diagram.
     * @param diagram
     * @param element the node to be removed.
     */
    removePoint(element: any) {
        if (!element.isNode()) // Only a node can be removed
            return;
        // Find the HyperEdge this edge belong to
        const hyperEdge = this.id2hyperEdge.get(this.getHyperEdgeId(element));
        if (hyperEdge === undefined)
            return; // Nothing should be done if no HyperEdge here
        hyperEdge.removeNode(element);
    }

    addPoint(renderedPosition: Position,
             element: any) {
        if (!element.isEdge()) // Work for edge only
            return;
        // Find the HyperEdge this edge belong to
        const hyperEdgeId = this.getHyperEdgeId(element);
        if (!hyperEdgeId)
            return; // Do nothing
        const hyperEdge = this.id2hyperEdge.get(hyperEdgeId);
        if (hyperEdge === undefined)
            return; // Nothing should be done if no HyperEdge here
        hyperEdge.insertNode(renderedPosition, element);
    }

    getHyperEdgeId(element: any) {
        // Try reactomeId first
        let hyperEdgeId = element.data('reactomeId');
        if (hyperEdgeId)
            return hyperEdgeId;
        // Try hyperEdgeId for flowLine
        hyperEdgeId = element.data('hyperEdgeId');
        return hyperEdgeId; // This may be undefined
    }

    disableEditing(diagram: DiagramComponent) {
        // Disable node dragging
        diagram.cy.nodes().grabify().panify();
        diagram.cy.nodes('.Compartment').panify();
        diagram.cy.nodes().forEach((node: any) => {
            this.assignLabelToCompartment(node, diagram.cy);
        });

        if (this.id2hyperEdge === undefined || this.id2hyperEdge.size === 0)
            return; // Nothing needs to be done
        this.id2hyperEdge.forEach((hyperEdge, _) => {
            hyperEdge.enableRoundSegments();
        });
        this.id2hyperEdge.clear(); // Reset it
    }

    /**
     * Remove the editing artifacts left in the network: fold compartment label nodes back into their
     * compartments and collapse edge point nodes (bend points and input/output hubs) not tracked by any
     * HyperEdge. disableEditing() only handles the HyperEdges tracked in id2hyperEdge, but a network
     * captured in the editing mode (an undo snapshot, a backup, or one synced from another tab) can be
     * displayed again without them. If such a network is uploaded as is, the diagram converter at the
     * server side cannot read it (e.g. WNT, 3858498, saved on 2026-11-23 lost most of its inputs and
     * got wrong compartment bounds during slicing).
     * Call this after disableEditing() and before generating the JSON to be uploaded.
     */
    removeEditingArtifacts(diagram: DiagramComponent) {
        const cy = diagram.cy;
        cy.nodes('.' + LABEL_CLASS).forEach((node: any) => {
            this.assignLabelToCompartment(node, cy);
        });
        const pointNodes = cy.nodes('.' + EDGE_POINT_CLASS);
        if (pointNodes.empty())
            return;
        const id2edges = new Map<number | string, any[]>();
        pointNodes.connectedEdges().forEach((edge: any) => {
            const id = this.getHyperEdgeId(edge);
            if (id === undefined)
                return;
            id2edges.set(id, [...(id2edges.get(id) || []), edge]);
        });
        id2edges.forEach((edges, id) => {
            const hyperEdge = new HyperEdge(this, cy, id);
            for (const edge of edges) {
                hyperEdge.registerObject(edge);
                hyperEdge.registerObject(edge.source());
                hyperEdge.registerObject(edge.target());
            }
            hyperEdge.enableRoundSegments();
        });
        const remaining = cy.nodes('.' + EDGE_POINT_CLASS);
        if (remaining.nonempty())
            console.warn('Edge point nodes cannot be collapsed: ' + remaining.map((node: any) => node.id()).join(', '));
    }

    disableReactionEditing(id: number|string, diagram: DiagramComponent) {
        if (!this.id2hyperEdge.has(id))
            return; // Not in the editing mode
        const hyperEdge = this.id2hyperEdge.get(id);
        hyperEdge?.enableRoundSegments();
        hyperEdge?.disablePan();
        this.id2hyperEdge.delete(id);
    }

    enableEditing(diagram: DiagramComponent) {
        // Enable node dragging first
        diagram.cy.nodes().grabify().unpanify();
        
        // Keep compartments draggable in edit mode.
        diagram.cy.nodes('.Compartment').grabify().unpanify();
        diagram.cy.nodes('.Compartment').forEach((compartment: any) => {
            this.enableCompartmentEditing(compartment, diagram.cy);
        });
        // Get the position of nodes to be used for edges
        const id2node = new Map<string, any>();
        diagram.cy.nodes().forEach((node: any) => {
            id2node.set(node.data('id'), node);
        });
        const id2edges = new Map<number | string, any[]>();
        diagram.cy.edges().forEach((edge: any) => {
            const id = this.getHyperEdgeId(edge);
            id2edges.set(id, [...(id2edges.get(id) || []), edge]);
        });
        this.id2hyperEdge.clear();
        id2edges.forEach((edges, id) => {
            // convert all edges for a reaction into an HyperEdge object for easy editing
            const hyperEdge: HyperEdge = new HyperEdge(this, diagram.cy, id);
            hyperEdge.expandEdges(edges, id2node);
            this.id2hyperEdge.set(id, hyperEdge);
        });
        // Make sure all round-segments have been converted for editing
        diagram.cy.edges().forEach((edge: any) => {
            let curveStyle = edge.style('curve-style');
            if (curveStyle === 'round-segments') {
                const edgeData = this.copyData(edge.data());
                edgeData.curveStyle = 'segments';
                const edgeCopy: EdgeDefinition = {
                    data: edgeData,
                    classes: edge.classes()
                }
                diagram.cy.remove(edge);
                diagram.cy.add(edgeCopy);
            }
        });
        // Call this to make sure all new edges can be flagged for sub-pathways if any
        diagram.flag([], diagram.cy);
    }

    /**
     * This method is used to enable layout editing for one specific reaction.
     * It is a simiplifed version of enableEditing().
     * @param id this usually should be reactomeId for the requested reaction.
     * @param diagram 
     */
    enableReactionEditing(id: string|number, diagram: DiagramComponent) {
        // Get the position of nodes to be used for edges
        const id2node = new Map<string, any>();
        diagram.cy.nodes().forEach((node: any) => {
            id2node.set(node.data('id'), node);
        });
        const edges = diagram.cy.edges().filter((edge: any) => this.getHyperEdgeId(edge) === id);
        // convert all edges for a reaction into an HyperEdge object for easy editing
        const hyperEdge: HyperEdge = new HyperEdge(this, diagram.cy, id);
        hyperEdge.expandEdges(edges.toArray(), id2node);
        this.id2hyperEdge.set(id, hyperEdge);
        // For single reaction, there is not need to make sure all round-segments have been converted for editing
        // Call this to make sure all new edges can be flagged for sub-pathways if any
        diagram.flag([], diagram.cy);
        return hyperEdge;
    }

    positionsFromRelativeToAbsolute(edge: any,
        id2node: Map<string, any>
    ) {
        // Get distances and weights first
        let distances = edge.data('distances');
        if (distances === undefined || distances.length === 0)
            return undefined;
        distances = distances.split(" ");
        if (!Array.isArray(distances))
            distances = [distances];
        let weights = edge.data('weights').split(" ");
        if (!Array.isArray(weights))
            weights = [weights]

        // Get the source and target coordinates
        const sourcePos = id2node.get(edge.data('source')).position();
        const sourceEndpoint = edge.data('sourceEndpoint').split(' ');
        const fromPos = {
            x: +sourceEndpoint[0] + sourcePos.x,
            y: +sourceEndpoint[1] + sourcePos.y
        }
        const targetPos = id2node.get(edge.data('target')).position();
        const targetEndpoint = edge.data('targetEndpoint').split(' ');
        const toPos = {
            x: +targetEndpoint[0] + targetPos.x,
            y: +targetEndpoint[1] + targetPos.y
        }

        const poses: Position[] = this.relativeToAbsolute(fromPos,
            toPos, distances, weights
        );
        return poses;
    }

    /**
     * Convert from the relative positions to the absolute positions. This is basically
     * the reverse of method, absoluteToRelative(), in DiagramService, originally implemented
     * by Eliot and Chuqiao.
     * @param source
     * @param target 
     * @param distances 
     * @param weights 
     */
    private relativeToAbsolute(source: Position,
        target: Position,
        distances: number[],
        weights: number[]): Position[] {
        const mainVector = array([target.x - source.x, target.y - source.y]); // Edge vector
        const orthoVector = array([-mainVector.y, mainVector.x]) // Perpendicular vector
            .normalize(); //Normalized to have the distance expressed in pixels https://math.stackexchange.com/a/413235/683621
        let transform = array([
            [mainVector.x, mainVector.y],
            [orthoVector.x, orthoVector.y],
        ]); // Instead of using inv as in the original Eliot's method, the original transform should be used here.

        const absolutePositions = [];
        for (let i = 0; i < distances.length; i++) {
            // Make sure weight first
            const relPos = array([[weights[i], distances[i]]]);
            const absPos = relPos.multiply(transform);
            // Need to convert it into integers for comparison
            const position = {
                x: Math.round(absPos.get(0, 0) + source.x),
                y: Math.round(absPos.get(0, 1) + source.y)
            }
            // Force it to be integer
            absolutePositions.push(position);
        }
        return absolutePositions;
    }

    /**
     * Copied directly from diagram.service.ts to avoid changing the code there.
     * @param source
     * @param target 
     * @param toConvert 
     * @returns 
     */
    absoluteToRelative(source: Position, target: Position, toConvert: Position[]) {
        const distances = [];
        const weights = [];
        const mainVector = array([target.x - source.x, target.y - source.y]); // Edge vector
        const orthoVector = array([-mainVector.y, mainVector.x]) // Perpendicular vector
          .normalize(); //Normalized to have the distance expressed in pixels https://math.stackexchange.com/a/413235/683621
        let transform = array([
          [mainVector.x, mainVector.y],
          [orthoVector.x, orthoVector.y],
        ]).inv(); // Should always be invertible if the ortho vector is indeed perpendicular
    
        for (let coord of toConvert) {
          const absolute = array([[coord.x - source.x, coord.y - source.y]]);
          const relative = absolute.multiply(transform);
          weights.push(relative.get(0, 0))
          distances.push(relative.get(0, 1))
        }
        return {distances: distances, weights: weights};
    }

    copyData(data: any): any {
        return this.instanceUtils.copyData(data);
    }

    /**
     * A utitlity method to find the intersection point between a line that is drawn between externalPoint and
     * the node's position and the node's bounding rectangle. 
     * @param externalPoint 
     * @param node 
     */
    findIntersection(externalPoint: Position, node: any) {
        // The rectangle information of the node
        const center = node.position();
        // Give the bounding rectangle some buffer
        // by following the Java desktop version
        const width = node.width() + RENDERING_CONSTS.CONNECT_BUFFER * 2;
        const height = node.height() + RENDERING_CONSTS.CONNECT_BUFFER * 2;
        const halfWidth = width / 2.0;
        const halfHeight = height / 2.0;
        // Direction vector from external point to the rectangle's center
        const direction = {
            x: center.x - externalPoint.x,
            y: center.y - externalPoint.y
        };
        // t is the value in the following line between center and externalPoint:
        // L(t) = P + t(C-P)
        // Here P is the external point and C is the center and L(t) is a point
        // in the line that is created between P and C.
        // To simplify the code, calculate all four potential intersection together
        // and then determine what is the intersection
        // Check intersection with the left (x = center.x - halfWidth)
        // We need to calculate all four sides in order to find the intersection point
        // since we use either x or y, not both to calculate t-values
        const tValues: number[] = [];
        if (direction.x !== 0) {
            // Left
            let t = (center.x - halfWidth - externalPoint.x) / direction.x;
            tValues.push(t);
            // Right
            t = (center.x + halfWidth - externalPoint.x) / direction.x;
            tValues.push(t)
        }
        if (direction.y !== 0) {
            // bottom
            let t = (center.y + halfHeight - externalPoint.y) / direction.y;
            tValues.push(t);
            // top
            t = (center.y - halfHeight - externalPoint.y) / direction.y;
            tValues.push(t);
        }
        // Filter valid t avlues and find the closest point to the center
        // which has the largest t
        const validIntersections = tValues.filter(t => t >= 0 && t <= 1)
                                          .map(t => ({
                                            x: externalPoint.x + t * direction.x,
                                            y: externalPoint.y + t * direction.y,
                                            t: t
                                          }))
                                          .filter(point => 
                                            point.x >= center.x - halfWidth && point.x <= center.x + halfWidth && 
                                            point.y >= center.y - halfHeight && point.y <= center.y + halfHeight
                                          );
        if (validIntersections.length > 0) {
            // Find the closest intersection point (smallest t)
            const closestIntersection = validIntersections.reduce((closest, current) => 
                current.t > closest.t ? current : closest
            );
            return { x: closestIntersection.x, y: closestIntersection.y };
        }
        // Default to return the position of the node
        return {
            x: center.x,
            y: center.y
        }
    }
}
